import { isIP } from "node:net";
import { getJpas, getTrackedMail } from "@/db";
import { RYBBIT_HOST, RYBBIT_SITE_ID } from "@/lib/analytics";
import { jpaParam } from "@/lib/seo";

const appUrl = () => process.env.APP_URL || "https://examensradar.de";

/** Link kinds a mail can carry; only the results button for now. */
type Link = "results";

export interface Clicker {
	ip: string | null;
	userAgent: string | null;
}

/**
 * Reports the click to Rybbit as a `mail_click` custom event carrying only the
 * link kind and the office.
 *
 * Without RYBBIT_API_KEY (an `ingest:write` key for this site) Rybbit ignores
 * the forwarded IP and user agent and sees every click as this server, which
 * collapses visitors into one and may trip its bot filter.
 */
async function reportClick(
	link: Link,
	jpaSlug: string,
	clicker: Clicker,
): Promise<void> {
	const apiKey = process.env.RYBBIT_API_KEY;
	const body = {
		type: "custom_event",
		site_id: RYBBIT_SITE_ID,
		event_name: "mail_click",
		hostname: new URL(appUrl()).hostname,
		pathname: `/r/${link}`,
		properties: JSON.stringify({ link, jpa: jpaSlug }),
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
 * Returns the office page for `/r/<jpa>` and, with a `clicker`, reports the
 * click. The URL names only the office, so a link is the same for every
 * subscriber and a click cannot be tied to one. The target comes from our own
 * data: an unknown office lands on the home page, unreported.
 *
 * The report is not awaited: the redirect must not wait on analytics.
 */
export async function followResultsLink(
	jpaSlug: string,
	clicker?: Clicker,
): Promise<{ location: string; reported?: Promise<void> }> {
	const jpa = (await getJpas()).find((j) => jpaParam(j.slug) === jpaSlug);
	if (!jpa?.websiteUrl) return { location: appUrl() };

	const reported = clicker
		? reportClick("results", jpa.slug, clicker)
		: undefined;
	return { location: jpa.websiteUrl, reported };
}

/**
 * Legacy `/r/<mailId>/results` links, sent in mails for a few hours before the
 * links became per office. Still redirects so those mails keep working, but
 * never reports: these URLs identify a single mail. Remove once those mails
 * are stale.
 */
export async function followLegacyMailLink(
	mailId: string,
	link: string,
): Promise<string> {
	if (link !== "results") return appUrl();
	return (await getTrackedMail(mailId))?.websiteUrl ?? appUrl();
}

export const redirectTo = (location: string) =>
	new Response(null, {
		status: 302,
		headers: {
			Location: location,
			"Cache-Control": "no-store",
			// The office's site only sees examensradar.de, not which link.
			"Referrer-Policy": "origin",
			"X-Robots-Tag": "noindex",
		},
	});
