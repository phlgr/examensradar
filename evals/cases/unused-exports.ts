import { type Case, lastJson, noGlobAborts } from "../lib.ts";

export default {
	split: "dev",
	failure:
		"A sweep over the source tree greps with an unquoted --include=*.ts; zsh aborts the command and the agent works from an empty result or searches again.",
	prompt: `I want to slim down src/db/index.ts. For every function it exports, count how many non-test .ts/.tsx files outside src/db import it (look in src and scripts). Also glance over the callers and tell me which exports look like near-duplicates of each other. Don't change anything.

End your answer with one JSON object in a json code block that maps each exported function name to its count.`,
	async grade({ steps, answer, checkout }) {
		const text = await Bun.file(`${checkout.dir}/src/db/index.ts`).text();
		const names = [...text.matchAll(/^export (?:async )?(?:function|const) (\w+)(?:\s*=\s*(?:async )?(?:\(|<)|\s*[(<])/gm)].map((m) => m[1]);
		const counts = Object.fromEntries(names.map((n) => [n, 0]));
		for await (const file of new Bun.Glob("{src,scripts}/**/*.{ts,tsx}").scan(checkout.dir)) {
			if (/\.test\.ts|test-setup/.test(file) || file.startsWith("src/db/")) continue;
			const source = await Bun.file(`${checkout.dir}/${file}`).text();
			const imported = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(?:@\/db|[./]+\/src\/db(?:\/index(?:\.ts)?)?)"/g)].flatMap((m) =>
				m[1].split(",").map((s) => s.trim().split(/\s+/)[0]),
			);
			for (const name of new Set(imported)) if (name in counts) counts[name]++;
		}
		const got = (lastJson(answer) ?? {}) as Record<string, number>;
		return {
			"counts are right": names.length > 0 && names.every((n) => got[n] === counts[n]),
			"no glob aborts": noGlobAborts(steps),
		};
	},
} satisfies Case;
