import { afterEach, expect, test } from "bun:test";
import {
	addEmailSubscription,
	confirmSubscriber,
	createJpa,
	leaseDueMails,
	upsertPendingSubscriber,
} from "../db/index.ts";
import { sentMails } from "../test-setup.ts";
import { drainMailOutbox } from "./mail-outbox.ts";
import { checkJpa } from "./scraper.ts";
import { followLegacyMailLink, followResultsLink } from "./tracked-link.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const serve = (content: string) => {
	globalThis.fetch = (async () =>
		new Response(
			`<html><body><article id="main">${content}</article></body></html>`,
		)) as unknown as typeof fetch;
};

const reader = { ip: "203.0.113.7", userAgent: "Mozilla/5.0 Test" };

/** A results mail sent for a fresh office; returns the office param in its link. */
const sendResultsMail = async () => {
	const id = crypto.randomUUID();
	const jpa = await createJpa({
		name: `Link-JPA ${id}`,
		slug: `link-${id}`,
		websiteUrl: `https://example.org/${id}`,
		scrapeUrl: "https://example.org/aktuelles",
		scrapeSelector: "article#main",
	});
	const email = `${id}@example.org`;
	const subscriber = await upsertPendingSubscriber(email, null);
	await addEmailSubscription(subscriber.id, jpa.id);
	await confirmSubscriber(subscriber.confirmToken);

	serve("alte Meldung");
	await checkJpa(jpa, () => {});
	serve("Neue Ergebnisse");
	await checkJpa(jpa, () => {});
	await drainMailOutbox();

	const mail = sentMails.find((sent) => sent.to === email) as
		| { text: string; html: string }
		| undefined;
	if (!mail) throw new Error("no results mail");
	const link = `https://examensradar.de/r/${jpa.slug}`;
	expect(mail.text).toContain(link);
	expect(mail.html).toContain(link);
	expect(mail.text).not.toContain(jpa.websiteUrl as string);
	return { jpa, email };
};

const captureReports = () => {
	const reports: {
		url: string;
		auth: string | null;
		body: Record<string, unknown>;
	}[] = [];
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		reports.push({
			url,
			auth: new Headers(init.headers).get("Authorization"),
			body: JSON.parse(String(init.body)),
		});
		return new Response("{}");
	}) as unknown as typeof fetch;
	return reports;
};

test("the results button redirects to the office and reports the click to Rybbit", async () => {
	const { jpa, email } = await sendResultsMail();
	const reports = captureReports();
	process.env.RYBBIT_API_KEY = "test-key";

	const { location, reported } = await followResultsLink(jpa.slug, reader);
	await reported;
	delete process.env.RYBBIT_API_KEY;

	expect(location).toBe(jpa.websiteUrl as string);
	expect(reports).toHaveLength(1);
	expect(reports[0]?.url).toEndWith("/track");
	expect(reports[0]?.auth).toBe("Bearer test-key");
	expect(reports[0]?.body).toMatchObject({
		type: "custom_event",
		event_name: "mail_click",
		pathname: "/r/results",
		ip_address: reader.ip,
		user_agent: reader.userAgent,
	});
	expect(JSON.parse(String(reports[0]?.body.properties))).toEqual({
		link: "results",
		jpa: jpa.slug,
	});
	expect(JSON.stringify(reports)).not.toContain(email);
});

test("a HEAD probe redirects without reporting", async () => {
	const { jpa } = await sendResultsMail();
	const reports = captureReports();

	const { location, reported } = await followResultsLink(jpa.slug);

	expect(location).toBe(jpa.websiteUrl as string);
	expect(reported).toBeUndefined();
	expect(reports).toHaveLength(0);
});

test("unknown or tampered offices land on the home page unreported", async () => {
	const reports = captureReports();

	for (const jpa of ["no-such-office", "https:evil.com", ""]) {
		const { location } = await followResultsLink(jpa, reader);
		expect(location).toBe("https://examensradar.de");
	}
	expect(reports).toHaveLength(0);
});

test("legacy per-mail links still redirect but are never reported", async () => {
	const id = crypto.randomUUID();
	const jpa = await createJpa({
		name: `Legacy-JPA ${id}`,
		slug: `legacy-${id}`,
		websiteUrl: `https://example.org/${id}`,
		scrapeUrl: "https://example.org/aktuelles",
		scrapeSelector: "article#main",
	});
	const subscriber = await upsertPendingSubscriber(`${id}@example.org`, null);
	await addEmailSubscription(subscriber.id, jpa.id);
	await confirmSubscriber(subscriber.confirmToken);
	serve("alte Meldung");
	await checkJpa(jpa, () => {});
	serve("Neue Ergebnisse");
	await checkJpa(jpa, () => {});
	const [mail] = await leaseDueMails(new Date(), 50, 60_000);
	if (!mail) throw new Error("no queued mail");
	const reports = captureReports();

	expect(await followLegacyMailLink(mail.id, "results")).toBe(
		jpa.websiteUrl as string,
	);
	expect(await followLegacyMailLink(mail.id, "evil")).toBe(
		"https://examensradar.de",
	);
	expect(await followLegacyMailLink(crypto.randomUUID(), "results")).toBe(
		"https://examensradar.de",
	);
	expect(reports).toHaveLength(0);
});

test("a malformed client IP is left out instead of failing the event", async () => {
	const { jpa } = await sendResultsMail();
	const reports = captureReports();

	await (
		await followResultsLink(jpa.slug, {
			ip: "not-an-ip",
			userAgent: null,
		})
	).reported;

	expect(reports[0]?.body).not.toHaveProperty("ip_address");
	expect(reports[0]?.body).not.toHaveProperty("user_agent");
});
