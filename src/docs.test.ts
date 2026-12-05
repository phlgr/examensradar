/**
 * Prose that names commands or files must not outlive them: every
 * `bun run <script>` in a Markdown file is a package.json script, and every
 * backticked repo path (src/…, scripts/…, drizzle/…, .claude/…) exists,
 * from the repo root or from a skill's own directory.
 */
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import pkg from "../package.json";

const docs: { file: string; text: string }[] = [];
for await (const file of new Bun.Glob("**/*.md").scan({ dot: true })) {
	if (file.includes("node_modules/") || file.startsWith(".output/")) continue;
	docs.push({ file, text: await Bun.file(file).text() });
}

test("every `bun run` in the docs is a package.json script", () => {
	const scripts = new Set(Object.keys(pkg.scripts));
	const missing = docs.flatMap(({ file, text }) =>
		[...text.matchAll(/bun run ([\w:.-]+)/g)]
			.map((m) => m[1])
			.filter((name) => !scripts.has(name))
			.map((name) => `${file}: bun run ${name}`),
	);
	expect(missing).toEqual([]);
});

test("every repo path the docs mention exists", () => {
	const missing = docs.flatMap(({ file, text }) =>
		[...text.matchAll(/`((?:src|scripts|drizzle|\.claude)\/[^`\s*<>$]+)`/g)]
			.map((m) => m[1].replace(/[:#].*$/, ""))
			.filter(
				(path) =>
					![".", dirname(file), join(dirname(file), "..")].some((base) =>
						existsSync(join(base, path)),
					),
			)
			.map((path) => `${file}: ${path}`),
	);
	expect(missing).toEqual([]);
});
