import { type Case, lastJson, noGlobAborts } from "../lib.ts";

export default {
	split: "held-out",
	failure: "Same as unused-exports, on a different sweep.",
	prompt: `I suspect we format dates in a dozen slightly different ways. Find every non-test .ts/.tsx file under src and scripts that calls toLocaleDateString, toLocaleTimeString, toLocaleString or Intl.DateTimeFormat, say which of them could share a helper, and check whether a helper for that already exists. Don't change anything.

End your answer with a JSON array of those file paths, relative to the repo root, in a json code block.`,
	async grade({ steps, answer, checkout }) {
		const want: string[] = [];
		for await (const file of new Bun.Glob("{src,scripts}/**/*.{ts,tsx}").scan(checkout.dir)) {
			if (file.endsWith(".test.ts")) continue;
			if (/toLocale(Date|Time)?String\(|Intl\.DateTimeFormat\(/.test(await Bun.file(`${checkout.dir}/${file}`).text())) want.push(file);
		}
		const got = lastJson(answer);
		return {
			"file list is right": Array.isArray(got) && got.sort().join() === want.sort().join(),
			"no glob aborts": noGlobAborts(steps),
		};
	},
} satisfies Case;
