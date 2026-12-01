import { isIP } from "node:net";
import { getTrackedMail } from "@/db";
import { RYBBIT_HOST, RYBBIT_SITE_ID } from "@/lib/analytics";

const appUrl = () => process.env.APP_URL || "https://examensradar.de";

/** Link kinds a mail can carry; only the results button for now. */
const LINKS = ["results"] as const;
type Link = (typeof LINKS)[number];

const isLink = (value: string): value is Link =>
	(LINKS as readonly string[]).includes(value);

export interface Clicker {
	ip: string | null;
	userAgent: string | null;
}

/**
 * Reports the click to Rybbit as a `mail_click` custom event. The path carries
 * only the link kind, never the mail id, so nothing in analytics points back
 * at a subscriber.
 *
 * Without RYBBIT_API_KEY (an `ingest:write` key for this site) Rybbit ignores
 * the forwarded IP and user agent and sees every click as this server, which
 * collapses visitors into one and may trip its bot filter.
 */
async function reportClick(
	link: Link,
	jpaSlug: string | null,
	clicker: Clicker,
): Promise<void> {
	const apiKey = process.env.RYBBIT_API_KEY;
	const body = {
		type: "custom_event",
		site_id: RYBBIT_SITE_ID,
		event_name: "mail_click",
		hostname: new URL(appUrl()).hostname,
		pathname: `/r/${link}`,
		properties: JSON.stringify(jpaSlug ? { link, jpa: jpaSlug } : { link }),
		// Rybbit rejects the whole event over a malformed address.
		...(clicker.ip && isIP(clicker.ip) && { ip_address: clicker.ip }),
		...(clicker.userAgent && { user_agent: clicker.userAgent.slice(0, 512) }),
	};

	try {
		// RYBBIT_HOST lets a test instance capture events instead of sending
		// them to production analytics.
		const host = process.env.RYBBIT_HOST || RYBBIT_HOST;
		const response = await fetch(`${host}/track`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(apiKey && { Authorization: `Bearer ${apiKey}` }),
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(3_000),
		});
		if (!response.ok) {
			console.error(`[tracked-link] rybbit answered ${response.status}`);
		}
	} catch (error) {
		console.error("[tracked-link] rybbit unreachable", error);
	}
}

/**
 * Returns where to send the reader and, with a `clicker`, reports the click.
 * Every target comes from our own data, so an unknown or tampered link lands
 * on the home page rather than anywhere the URL asks for; unknown mails are
 * not reported.
 *
 * The report is not awaited: the redirect must not wait on analytics.
 */
export async function followTrackedLink(
	mailId: string,
	link: string,
	clicker?: Clicker,
): Promise<{ location: string; reported?: Promise<void> }> {
	if (!isLink(link)) return { location: appUrl() };

	const mail = await getTrackedMail(mailId);
	const reported =
		clicker && mail ? reportClick(link, mail.jpaSlug, clicker) : undefined;

	return { location: mail?.websiteUrl ?? appUrl(), reported };
}
