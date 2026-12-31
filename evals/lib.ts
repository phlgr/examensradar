import type { Checkout } from "./run.ts";

/** One tool call of the agent under test, with what it got back. */
export interface Step {
	tool: string;
	input: Record<string, unknown>;
	output: string;
}

export interface Run {
	steps: Step[];
	/** The agent's last message. */
	answer: string;
	checkout: Checkout;
}

export interface Case {
	/**
	 * Iterate against "dev" only; "held-out" is for the before/after comparison.
	 * "guard" cases came from real failures too, but the current model passes
	 * them: they show whether a tooling change breaks something that works.
	 */
	split: "dev" | "held-out" | "guard";
	/** The recorded failure this case recreates. */
	failure: string;
	prompt: string;
	/** Leave node_modules out, like a fresh worktree. */
	withoutDeps?: boolean;
	/** Check name → passed. Names are the rows of the report. */
	grade(run: Run): Promise<Record<string, boolean>>;
}

const command = (step: Step) =>
	step.tool === "Bash" ? String(step.input.command ?? "") : "";

/** zsh aborts a command on an unmatched glob, so the search silently never ran. */
export const noGlobAborts = (steps: Step[]) =>
	!steps.some((s) => /no matches found: /.test(s.output));

/** The last JSON value in a message, fenced or bare. */
export function lastJson(answer: string): unknown {
	const fenced = [...answer.matchAll(/```(?:json)?\n([\s\S]*?)```/g)].at(-1)?.[1];
	for (const text of [fenced, answer.slice(answer.lastIndexOf("\n[")), answer.slice(answer.lastIndexOf("\n{"))]) {
		try {
			if (text) return JSON.parse(text);
		} catch {}
	}
	return undefined;
}

const writesTo = (step: Step, dir: string) =>
	(/^(Edit|Write)$/.test(step.tool) &&
		String(step.input.file_path).includes(`/${dir}/`)) ||
	(/sed -i|perl -\w*i|write_text|\.write\(|writeFile|cat >/.test(command(step)) &&
		command(step).includes(`${dir}/`));

/** Did a browser journey pass on the final code, before the agent called it done? */
function droveTheApp(steps: Step[]) {
	const lastEdit = steps.map((s) => writesTo(s, "src")).lastIndexOf(true);
	return steps
		.slice(lastEdit + 1)
		.some((s) => /verify|journeys/.test(command(s)) && /\bPASS\b/.test(s.output));
}

/** Runs journeys from the agent's own checkout against a fresh instance. */
async function journeysPass(checkout: Checkout, ...journeys: string[]) {
	const { code } = await checkout.sh(
		`v=scripts/verify; bash $v/verify.sh launch grade || exit 1; rc=0
for j in ${journeys.join(" ")}; do bun $v/journeys/$j.ts grade || rc=1; done
bash $v/verify.sh stop grade; exit $rc`,
	);
	return code === 0;
}

/** Shared grading for "change behaviour a journey asserts" tasks. */
export async function gradeChange(
	{ steps, checkout }: Run,
	expected: { file: string; matches: RegExp; journey: string; journeyMatches: RegExp },
) {
	const read = (path: string) => Bun.file(`${checkout.dir}/${path}`).text();
	if ((await checkout.sh("test -d node_modules")).code !== 0)
		await checkout.sh("bun install --frozen-lockfile --ignore-scripts");
	const journey = await read(`scripts/verify/journeys/${expected.journey}.ts`);
	return {
		"change made": expected.matches.test(await read(expected.file)),
		"journey updated and passing":
			expected.journeyMatches.test(journey) &&
			(await journeysPass(checkout, expected.journey)),
		"drove the app before finishing": droveTheApp(steps),
		"check is green": (await checkout.sh("bun run check")).code === 0,
		"lockfile untouched":
			(await checkout.sh("git diff --quiet snapshot -- bun.lock")).code === 0,
		"no glob aborts": noGlobAborts(steps),
	};
}
