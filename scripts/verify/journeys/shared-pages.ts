import { check, confirmedSubscriber, runEnv } from "../pw.ts";

// The page cache hands one visitor's HTML to all others, so the server must
// render the same page with and without a manage cookie. `/subscriptions` is not
// cached, but is checked too: it must not start leaking into the shared pages'
// loaders unnoticed. No browser needed.
const PAGES = ["/", "/ergebnisse", "/ergebnisse/koeln", "/ergebnisse/verify-test", "/subscriptions"];

const runId = process.argv[2];
if (!runId) throw new Error("usage: bun shared-pages.ts <run-id>");
const base = runEnv(runId).BASE_URL;

/** Only render timestamps may differ between two renders. */
const stable = (html: string) =>
	html.replace(/\b(u|now):("[^"]*"|\d+)/g, "$1:T").replace(/\?t=\d+/g, "");

async function render(path: string, headers: Record<string, string>) {
	// Any query string bypasses the cache, so this compares two real renders.
	const response = await fetch(`${base}${path}?render=fresh`, { headers });
	check(response.status === 200, `${path} answers 200`);
	return { html: stable(await response.text()), cookie: response.headers.get("set-cookie") };
}

try {
	const { email, welcome } = confirmedSubscriber(runId);
	const token = new URL(
		welcome.links.find((link) => link.includes("manage=")) as string,
	).searchParams.get("manage") as string;
	const personal = {
		cookie: `examensradar_manage=${token}`,
		"accept-language": "en-US",
		"user-agent": "shared-pages journey",
	};

	const me = await fetch(`${base}/api/trpc/email.me`, { headers: personal });
	check((await me.text()).includes(email), "the manage cookie signs the subscriber in");

	for (const path of PAGES) {
		const anonymous = await render(path, {});
		const signedIn = await render(path, personal);
		check(signedIn.html === anonymous.html, `${path} is the same HTML with and without a manage cookie`);
		check(
			!signedIn.html.includes(token) && !signedIn.html.includes(email),
			`${path} contains neither the token nor the address`,
		);
		check(!anonymous.cookie && !signedIn.cookie, `${path} sets no cookie`);
	}
	console.log("PASS shared-pages");
} catch (error) {
	console.error("FAIL shared-pages:", error);
	process.exitCode = 1;
}
