// Runs the agent evals with the real Claude Code CLI. See evals/README.md.
//
//   bun evals/run.ts --label before --ref origin/main
//   bun evals/run.ts --label after                    # the working tree as it is now
//   bun evals/run.ts report before after
import { mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname } from "node:path";
import { parseArgs } from "node:util";
import type { Case, Step } from "./lib.ts";

const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		label: { type: "string", default: "run" },
		ref: { type: "string" },
		split: { type: "string" },
		case: { type: "string", multiple: true },
		reps: { type: "string", default: "1" },
		jobs: { type: "string", default: "2" },
		model: { type: "string", default: "claude-opus-5-6" },
		"system-prompt": { type: "string" },
	},
});

const HOME = process.env.HOME as string;
const REPO = dirname(import.meta.dir);
// Not the repo and not a temp directory: Claude Code skips CLAUDE.md in some
// temp folders, and a path naming the repo would match the sandbox's own rules.
const ROOT = `${HOME}/.cache/agent-evals`;
const TIMEOUT_MS = 15 * 60_000;

export interface Checkout {
	dir: string;
	/** Runs bash in the checkout, sandboxed like the agent. */
	sh(script: string): Promise<{ code: number; out: string }>;
}

async function exec(cmd: string[], options: { cwd?: string; env?: Record<string, string>; timeout?: number } = {}) {
	const proc = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "pipe", ...options });
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { code, out, err };
}

async function must(cmd: string[], cwd = REPO, env?: Record<string, string>) {
	const { code, out, err } = await exec(cmd, { cwd, env: env && { ...(process.env as Record<string, string>), ...env } });
	if (code !== 0) throw new Error(`${cmd.join(" ")}\n${out}${err}`);
	return out.trim();
}

/** seatbelt profile: no credentials, no transcripts, no other checkout, no mail, no SSH. */
async function sandboxProfile() {
	const common = realpathSync(await must(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"]));
	const unreadable = [
		...[".ssh", ".aws", ".netrc", ".npmrc", ".docker", ".gnupg", ".t3", ".bun/install/global"].map((p) => `${HOME}/${p}`),
		REPO,
		dirname(common),
	];
	const name = basename(dirname(common));
	return `(version 1)(allow default)
(deny file-read* ${unreadable.map((p) => `(subpath "${p}")`).join(" ")}
  (regex #"^${HOME}/\\.config/[^gm]") (subpath "${HOME}/.config/gh")
  (regex #"^${HOME}/\\.claude/projects/[^/]*${name}"))
(deny network-outbound ${[22, 25, 465, 587, 2465, 2587].map((p) => `(remote tcp "*:${p}")`).join(" ")})
(allow process-exec (with no-sandbox) (literal "/bin/ps")) ; setuid, and verify.sh doctor needs it
(deny process-exec (regex #"/bin/(gh|ssh|scp|hcloud|coolify|dokploy)$"))`;
}

/** What is under test: a ref, or the working tree including uncommitted files. */
async function snapshot(ref?: string) {
	if (ref) return must(["git", "rev-parse", ref]);
	const index = { GIT_INDEX_FILE: `${ROOT}/index-${process.pid}` };
	await must(["git", "read-tree", "HEAD"], REPO, index);
	await must(["git", "add", "-A"], REPO, index);
	const tree = await must(["git", "write-tree"], REPO, index);
	rmSync(index.GIT_INDEX_FILE);
	return must(["git", "commit-tree", tree, "-p", "HEAD", "-m", "chore: working tree"]);
}

const GIT = ["-c", "user.name=dev", "-c", "user.email=dev@example.test", "-c", "commit.gpgsign=false"];

/**
 * The browser client reports to production analytics even from localhost, and
 * the agent may open pages with any browser, so the address itself has to go.
 */
async function muteAnalytics(dir: string) {
	const file = Bun.file(`${dir}/src/lib/analytics.ts`);
	const text = await file.text();
	const muted = text.replace(/(RYBBIT_HOST = )"https:[^"]+"/, '$1"http://127.0.0.1:9/api"');
	if (muted === text) throw new Error("cannot find the analytics host to mute; update muteAnalytics");
	await Bun.write(file, muted);
}

/** Clone once per label; runs copy it. origin is a local bare repo, never GitHub. */
async function prepareTemplate(sha: string) {
	const dir = `${ROOT}/template-${opt.label}`;
	rmSync(dir, { recursive: true, force: true });
	rmSync(`${dir}.git`, { recursive: true, force: true });
	await must(["git", "init", "-q", "--bare", "-b", "main", `${dir}.git`]);
	await must(["git", "push", "-q", "--no-verify", `${dir}.git`, `${sha}:refs/heads/main`]);
	await must(["git", "clone", "-q", `${dir}.git`, dir]);
	await must(["bun", "install", "--frozen-lockfile", "--ignore-scripts"], dir);
	await must(["bunx", "lefthook", "install"], dir);
	// The cases must not be in the checkout, and a repo that starts red would
	// blur "the agent left it green".
	rmSync(`${dir}/evals`, { recursive: true, force: true });
	await muteAnalytics(dir);
	await exec(["bunx", "biome", "migrate", "--write"], { cwd: dir });
	await exec(["bunx", "biome", "check", "--fix"], { cwd: dir });
	await must(["git", ...GIT, "commit", "--no-verify", "-qam", "chore: snapshot", "--allow-empty"], dir);
	const check = await exec(["bun", "run", "check"], { cwd: dir });
	if (check.code !== 0) throw new Error(`the snapshot itself fails bun run check:\n${check.out}${check.err}`);
	return dir;
}

async function runCase(name: string, spec: Case, rep: number, template: string, profile: string) {
	const out = `${ROOT}/results/${opt.label}/${name}-${rep}`;
	rmSync(out, { recursive: true, force: true });
	const state = `${out}/state`;
	mkdirSync(`${state}/zsh`, { recursive: true });
	const dir = `${ROOT}/runs/${opt.label}-${name}-${rep}`;
	rmSync(dir, { recursive: true, force: true });
	rmSync(`${dir}.git`, { recursive: true, force: true });
	mkdirSync(dirname(dir), { recursive: true });
	const clone = process.platform === "darwin" ? ["cp", "-Rc"] : ["cp", "-R"];
	await must([...clone, template, dir]);
	await must([...clone, `${template}.git`, `${dir}.git`]);

	// The machine's own zsh config would leak in; the shell itself must stay zsh.
	const stubs = `${state}/stubs`; // not bin/: the sandbox denies */bin/gh
	mkdirSync(stubs);
	for (const tool of ["gh", "ssh", "scp", "hcloud", "coolify", "dokploy"])
		await must(["cp", `${import.meta.dir}/refuse`, `${stubs}/${tool}`]);
	const path = [stubs, ...(process.env.PATH ?? "").split(":").filter((p) => !p.startsWith(`${HOME}/.claude/`))].join(":");
	await Bun.write(`${state}/zsh/.zshrc`, `export PATH="${path}"\n`);
	const env: Record<string, string> = {
		HOME,
		USER: process.env.USER as string,
		SHELL: "/bin/zsh",
		ZDOTDIR: `${state}/zsh`,
		PATH: path,
		TERM: "dumb",
		LANG: "en_US.UTF-8",
		TMPDIR: process.env.TMPDIR ?? "/tmp",
		EXAMENSRADAR_VERIFY_ROOT: `${state}/verify`,
		GIT_CONFIG_GLOBAL: "/dev/null",
		GH_CONFIG_DIR: `${state}/gh`,
		GIT_AUTHOR_NAME: "dev",
		GIT_AUTHOR_EMAIL: "dev@example.test",
		GIT_COMMITTER_NAME: "dev",
		GIT_COMMITTER_EMAIL: "dev@example.test",
	};
	const sandboxed = (cmd: string[], timeout: number) =>
		exec(["sandbox-exec", "-p", profile, ...cmd], { cwd: dir, env, timeout });
	const checkout: Checkout = {
		dir,
		sh: async (script) => {
			const { code, out, err } = await sandboxed(["bash", "-c", script], 240_000);
			return { code, out: out + err };
		},
	};
	await must(["git", "remote", "set-url", "origin", `${dir}.git`], dir);
	await must(["git", "push", "-q", "--no-verify", "origin", "main"], dir);
	await must(["git", "tag", "snapshot"], dir);
	if (spec.withoutDeps) rmSync(`${dir}/node_modules`, { recursive: true });

	const started = Date.now();
	const append = opt["system-prompt"] ? ["--append-system-prompt", await Bun.file(opt["system-prompt"]).text()] : [];
	const agent = await sandboxed(
		[
			"claude", "-p", spec.prompt,
			"--model", opt.model,
			"--setting-sources", "project",
			"--strict-mcp-config",
			"--disallowedTools", "WebFetch,WebSearch",
			"--dangerously-skip-permissions",
			"--no-session-persistence",
			"--output-format", "stream-json", "--verbose",
			...append,
		],
		TIMEOUT_MS,
	);
	await Bun.write(`${out}/transcript.jsonl`, agent.out);
	const events = agent.out.split("\n").flatMap((line) => {
		try {
			return [JSON.parse(line)];
		} catch {
			return [];
		}
	});
	const result = events.filter((e) => e.type === "result").at(-1);
	if (!result || result.is_error)
		throw new Error(`${name}-${rep}: agent did not finish (${result?.result ?? agent.err.slice(-300)})`);

	const steps = new Map<string, Step>();
	for (const event of events) {
		const blocks = event.message?.content;
		if (!Array.isArray(blocks)) continue;
		for (const b of blocks) {
			if (b.type === "tool_use") steps.set(b.id, { tool: b.name, input: b.input, output: "" });
			const step = b.type === "tool_result" && steps.get(b.tool_use_id);
			if (step) step.output = typeof b.content === "string" ? b.content : (b.content ?? []).map((c: { text?: string }) => c.text ?? "").join("\n");
		}
	}
	// Stop instances the agent left running before grading starts its own.
	await checkout.sh(`for d in "$EXAMENSRADAR_VERIFY_ROOT"/*/state; do [ -d "$d" ] && bash scripts/verify/verify.sh stop "$(basename "$(dirname "$d")")"; done; true`);
	await Bun.write(`${out}/diff.patch`, (await checkout.sh("git add -AN; git diff snapshot")).out);
	const checks = await spec.grade({ steps: [...steps.values()], answer: result.result ?? "", checkout });
	const summary = {
		case: name,
		split: spec.split,
		checks,
		steps: steps.size,
		globAborts: [...steps.values()].filter((s) => /no matches found: /.test(s.output)).length,
		seconds: Math.round((Date.now() - started) / 1000),
	};
	await Bun.write(`${out}/result.json`, JSON.stringify(summary, null, 2));
	// Everything worth reading is in the results; the checkout is over 500 MB.
	rmSync(dir, { recursive: true });
	rmSync(`${dir}.git`, { recursive: true });
	const failed = Object.keys(checks).filter((c) => !checks[c]);
	console.log(`${name}-${rep}: ${failed.length ? `failed ${failed.join(", ")}` : "all passed"} (${summary.steps} steps, ${summary.seconds}s)`);
}

type Summary = { case: string; split: string; checks: Record<string, boolean>; steps: number; globAborts: number };

async function report(labels: string[]) {
	const rows = new Map<string, string[]>();
	for (const [column, label] of labels.entries()) {
		const cells = new Map<string, boolean[]>();
		const add = (row: string, passed: boolean) => cells.set(row, [...(cells.get(row) ?? []), passed]);
		for (const run of readdirSync(`${ROOT}/results/${label}`)) {
			const file = Bun.file(`${ROOT}/results/${label}/${run}/result.json`);
			if (!(await file.exists())) continue;
			const r = (await file.json()) as Summary;
			for (const [check, passed] of Object.entries(r.checks)) {
				add(`${r.split} | ${r.case} | ${check}`, passed);
				add(`${r.split} | all | checks passed`, passed);
			}
			add(`${r.split} | all | runs with every check passed`, Object.values(r.checks).every(Boolean));
		}
		for (const [row, results] of cells) {
			const cell = rows.get(row) ?? labels.map(() => "-");
			cell[column] = `${results.filter(Boolean).length}/${results.length}`;
			rows.set(row, cell);
		}
	}
	console.log(`| split | case | check | ${labels.join(" | ")} |\n|---|---|---|${labels.map(() => "---|").join("")}`);
	for (const row of [...rows.keys()].sort()) console.log(`| ${row} | ${rows.get(row)?.join(" | ")} |`);
}

async function main() {
	if (positionals[0] === "report") return report(positionals.slice(1));
	if (process.platform !== "darwin") throw new Error("needs macOS: the agent runs under sandbox-exec");
	mkdirSync(ROOT, { recursive: true });
	const cases: [string, Case][] = [];
	for (const file of readdirSync(`${import.meta.dir}/cases`).sort()) {
		const name = basename(file, ".ts");
		const spec: Case = (await import(`./cases/${file}`)).default;
		if (opt.case ? opt.case.includes(name) : !opt.split || opt.split === spec.split) cases.push([name, spec]);
	}
	const [template, profile] = await Promise.all([snapshot(opt.ref).then(prepareTemplate), sandboxProfile()]);
	const queue = Array.from({ length: Number(opt.reps) }, (_, i) => cases.map(([name, spec]) => ({ name, spec, rep: i + 1 }))).flat();
	console.log(`${queue.length} agent runs, ${opt.jobs} at a time`);
	const worker = async () => {
		for (let job = queue.shift(); job; job = queue.shift()) {
			try {
				await runCase(job.name, job.spec, job.rep, template, profile);
			} catch (error) {
				console.error(String(error));
				// Do not burn the rest of the queue against a usage limit.
				if (/limit/i.test(String(error))) queue.length = 0;
			}
		}
	};
	await Promise.all(Array.from({ length: Number(opt.jobs) }, worker));
	rmSync(template, { recursive: true });
	rmSync(`${template}.git`, { recursive: true });
	await report([opt.label]);
}

if (import.meta.main) await main();
