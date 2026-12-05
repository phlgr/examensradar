/**
 * The layering rules, as code. Each test names the rule it guards; when one
 * fails, fix the import rather than the allowlist unless the rule itself is
 * wrong. Type-only imports are ignored (the transpiler drops them), so client
 * code may still `import type` from the server.
 */
import { expect, test } from "bun:test";

type Source = { file: string; text: string; imports: string[] };

const transpilers = {
	ts: new Bun.Transpiler({ loader: "ts" }),
	tsx: new Bun.Transpiler({ loader: "tsx" }),
};

const sources: Source[] = [];
for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan(".")) {
	if (file === "src/routeTree.gen.ts") continue;
	const text = await Bun.file(file).text();
	const loader = file.endsWith(".tsx") ? "tsx" : "ts";
	const imports = transpilers[loader].scanImports(text).map((i) => i.path);
	sources.push({ file, text, imports });
}

const isTest = (file: string) =>
	file.endsWith(".test.ts") || file === "src/test-setup.ts";

/** `file: import` pairs breaking a rule, for a readable failure message. */
const offenders = (
	files: (file: string) => boolean,
	banned: (path: string, file: string) => boolean,
) =>
	sources
		.filter((s) => files(s.file))
		.flatMap((s) =>
			s.imports.filter((p) => banned(p, s.file)).map((p) => `${s.file}: ${p}`),
		);

const serverOnly = (path: string) =>
	/^@\/(server|db)(\/|$)/.test(path) ||
	/(^|\/)(server|db)\//.test(path) ||
	path === "nodemailer" ||
	path.startsWith("bun:") ||
	path.startsWith("drizzle-orm");

test("client code (components, lib) never imports server-only modules at runtime", () => {
	expect(
		offenders(
			(f) =>
				(f.startsWith("src/components/") || f.startsWith("src/lib/")) &&
				!isTest(f),
			serverOnly,
		),
	).toEqual([]);
});

test("page routes load server data only through createServerFn in public-data.ts", () => {
	expect(
		offenders(
			(f) => f.startsWith("src/routes/") && f.endsWith(".tsx"),
			(p) => serverOnly(p) && p !== "@/server/public-data",
		),
	).toEqual([]);
});

test("route handlers use src/db and src/server helpers, never ad-hoc queries", () => {
	expect(
		offenders(
			(f) => f.startsWith("src/routes/"),
			(p) => p.startsWith("drizzle-orm") || /(^|\/)db\/schema/.test(p),
		),
	).toEqual([]);
});

test("only src/db builds queries (drizzle-orm and the schema stay inside it)", () => {
	expect(
		offenders(
			(f) => !f.startsWith("src/db/") && !isTest(f),
			(p) => p.startsWith("drizzle-orm") || /(^|\/)db\/schema/.test(p),
		),
	).toEqual([]);
});

test("SMTP is reached only via the outbox: nodemailer only in mail.ts, mail.ts only from mail-outbox.ts", () => {
	expect(
		offenders(
			(f) => f !== "src/server/mail.ts" && !isTest(f),
			(p) => p === "nodemailer",
		),
	).toEqual([]);
	expect(
		offenders(
			(f) => f !== "src/server/mail-outbox.ts" && !isTest(f),
			(p) => /(^|\/)mail(\.ts)?$/.test(p),
		),
	).toEqual([]);
});

test("the legacy ntfy `subscription` table is an archive: nothing outside the schema touches it", () => {
	const users = sources
		.filter((s) => s.file !== "src/db/schema.ts" && !isTest(s.file))
		.filter((s) => s.text.includes("legacyNtfySubscription"))
		.map((s) => s.file);
	expect(users).toEqual([]);
});

// A notification is only as exactly-once as this hash: a write that does not
// compare-and-swap (an upsert, or an update not keyed on the old hash) lets a
// concurrent scraper check claim or lose a change behind its back.
test("scrape_state.content_hash is only ever set through a compare-and-swap", () => {
	const db = sources.find((s) => s.file === "src/db/index.ts");
	const unguarded = (db?.text.split(/^export /m) ?? [])
		.filter((block) => block.includes("schema.scrapeState"))
		.filter((block) => /contentHash:\s*(?!null\b)\w/.test(block))
		.filter(
			(block) =>
				block.includes("onConflictDoUpdate") ||
				!/\.where\([\s\S]*schema\.scrapeState\.contentHash/.test(block),
		)
		.map((block) => block.match(/const (\w+)/)?.[1] ?? block.slice(0, 40));
	expect(unguarded).toEqual([]);
});

// src/db is exempt: drizzle-kit loads schema.ts without the tsconfig alias.
test("app code imports across directories with the @/ alias, not ../", () => {
	expect(
		offenders(
			(f) => !isTest(f) && !f.startsWith("src/db/"),
			(p) => p.startsWith("../") && !p.endsWith(".css?url"),
		),
	).toEqual([]);
});
