# Agent evals

Small tasks that recreate mistakes coding agents kept making in this repo, run with the real Claude Code CLI. Use them to check whether a change to `CLAUDE.md`, project settings, skills or scripts helps, and whether it breaks something that worked.

```bash
bun evals/run.ts --label before --ref origin/main --reps 3
# edit CLAUDE.md, .claude/, scripts/ …
bun evals/run.ts --label after --reps 3     # the working tree, uncommitted files included
bun evals/run.ts report before after
```

Other options: `--case <name>` (repeatable), `--split dev|held-out|guard`, `--jobs` (default 2), `--model`, and `--system-prompt <file>` to append text to the system prompt.

Every run spends real Claude usage. The queue stops when a usage limit is hit. Transcripts, diffs and results are in `~/.cache/agent-evals/results/<label>/`; read a few transcripts before believing a score.

## Cases

One file per case in `evals/cases`: the prompt, the failure it recreates and how it is graded.

| Split | Use |
|---|---|
| `dev` | Iterate against these. |
| `held-out` | Only for the before/after comparison, so a fix is not fitted to its own test. |
| `guard` | Failures seen in real use that the current model no longer makes. They catch regressions and say nothing about improvement. |

Write cases as synthetic tasks. This repository is public, so nothing from a real transcript belongs here. If a new case does not fail on `main`, it is a guard; do not sharpen the prompt until it fails.

Three runs per case only show large effects. Use more before trusting a small difference.

## Isolation

Each run gets a fresh clone whose `origin` is a local bare repository. The agent runs with project settings only, no MCP servers, no web tools and a plain zsh, under a macOS sandbox that blocks:

- credentials, other checkouts of this repo and earlier transcripts of it
- SSH and mail ports, and the `gh` and server CLIs

The production analytics address is replaced in the clone, because the browser client reports there even from localhost. `evals/` is removed from it, so the agent cannot read the graders.

This stops accidents. It is not a boundary against a hostile agent: other network access stays open, since the CLI needs it.
