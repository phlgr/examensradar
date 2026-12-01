// Journey: results mail → "Ergebnisse ansehen" → /r/<office> → office page,
// with the click reported to (the sidecar's stand-in for) Rybbit.
// See features/admin-scraper.md. Needs subscribe-confirm first.
// Usage: bun tracked-link.ts <run-id>
import { readFileSync } from "node:fs";
import { check, confirmedSubscriber, open, waitForMail } from "../pw.ts";

const v = await open("tracked-link");
const { page } = v;
const { email } = confirmedSubscriber(v.runId);
const stateDir = `${v.env.RUN_DIR}/state`;
const rybbitEvents = () => {
	try {
		return readFileSync(`${stateDir}/rybbit.jsonl`, "utf8")
			.trim()
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line)) as {
			authorization: string | null;
			body: Record<string, string>;
		}[];
	} catch {
		return [];
	}
};
const waitForEvents = async (n: number) => {
	for (let i = 0; i < 50 && rybbitEvents().length < n; i++) await Bun.sleep(100);
	return rybbitEvents();
};
const head = (url: string) => fetch(url, { method: "HEAD", redirect: "manual" });
const get = (url: string) => fetch(url, { redirect: "manual" });

try {
	await v.visit(`${v.base}/admin/login`);
	await page.getByLabel("Passwort").fill(v.env.ADMIN_PASSWORD);
	await page.getByRole("button", { name: "Anmelden" }).click();
	await page.waitForURL(/\/admin$/);
	await Bun.$`${import.meta.dir}/../verify.sh fixture ${v.runId} ${`<p>Ergebnisse ${Date.now()}</p>`}`.quiet();
	await v.card("JPA Verifikation (Test)").getByRole("button", { name: "Jetzt prüfen" }).click();
	await v.card("JPA Verifikation (Test)").getByText(/Änderung erkannt/).waitFor();
	await v.proof("change-detected");

	const mail = await waitForMail(v.runId, email, /Neue Ergebnisse: JPA Verifikation/);
	const tracked = mail.links.find((link) => link.includes("/r/"));
	check(
		tracked === `${v.base}/r/verify-test`,
		`results button links through ${v.base}/r/verify-test (${tracked})`,
	);
	check(
		!mail.links.includes(v.env.FIXTURE_URL),
		"the office URL itself is not in the mail",
	);

	// HEAD first: a mail-gateway probe must redirect but not count as a click.
	const probe = await head(tracked!);
	check(
		probe.status === 302 && probe.headers.get("location") === v.env.FIXTURE_URL,
		"HEAD gets the 302 to the office page",
	);
	await Bun.sleep(500);
	check(rybbitEvents().length === 0, "HEAD reported nothing to Rybbit");

	// The reader clicks: a real browser navigation following the redirect.
	await page.goto(tracked!);
	await page.waitForURL(v.env.FIXTURE_URL);
	await page.getByText(/Ergebnisse \d+/).waitFor();
	await v.proof("landed-on-office-page");
	check(page.url() === v.env.FIXTURE_URL, "the click lands on the office page");

	const [event] = await waitForEvents(1);
	check(!!event, "the click reached Rybbit's /track");
	check(event.authorization === "Bearer verify-rybbit-key", "sent with the API key as bearer");
	check(
		event.body.type === "custom_event" &&
			event.body.event_name === "mail_click" &&
			event.body.pathname === "/r/results",
		"custom_event mail_click on /r/results",
	);
	check(
		JSON.stringify(JSON.parse(event.body.properties)) ===
			JSON.stringify({ link: "results", jpa: "verify-test" }),
		"properties name the link and the office",
	);
	check(/Chrome/.test(event.body.user_agent ?? ""), "the reader's user agent is forwarded");
	check(!JSON.stringify(event).includes(email), "nothing about the subscriber reaches analytics");

	const unknown = await get(`${v.base}/r/no-such-office`);
	check(
		unknown.status === 302 && unknown.headers.get("location") === v.base,
		"an unknown office redirects home",
	);
	const tampered = await get(`${v.base}/r/https:evil.example`);
	check(
		tampered.status === 302 && tampered.headers.get("location") === v.base,
		"a tampered link redirects home, not to the URL it names",
	);
	// Per-mail links sent before the switch still work but are never reported.
	const legacy = await get(`${v.base}/r/${crypto.randomUUID()}/results`);
	check(
		legacy.status === 302 && legacy.headers.get("location") === v.base,
		"a legacy /r/<mailId>/results link with an unknown id redirects home",
	);
	const direct = await get(tracked!);
	check(
		direct.headers.get("cache-control") === "no-store" &&
			direct.headers.get("referrer-policy") === "origin",
		"redirect is uncached and sends only the origin as Referer",
	);
	await Bun.sleep(500);
	check(
		rybbitEvents().length === 2,
		"unknown/tampered/legacy links reported nothing; the direct GET reported one more",
	);

	await v.note("result", { email, tracked, events: rybbitEvents() });
	console.log("PASS tracked-link");
} catch (error) {
	await v.proof("failure").catch(() => {});
	console.error("FAIL tracked-link:", error);
	process.exitCode = 1;
} finally {
	await v.close();
}
