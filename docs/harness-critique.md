# Harness critique

This review covers the template's Claude Code harness (`.claude/`, `CLAUDE.md`, `AGENTS.md`) and its CI.

The strict TypeScript contract and the Jest/Playwright split are the strongest parts, and they are well argued in `CLAUDE.md`. Most of what follows is about the parts that look like they work but don't.

Findings are ordered by impact. The CI items are fixed in the same PR as this file. The harness items are listed for a follow-up.

## 1. The hooks do not fire (high)

### Wrong matcher format

The `matcher` on every tool hook in `.claude/settings.json` is an expression, for example `tool == "Edit" || tool == "Write"` or `tool == "Bash" && tool_input.command matches "git push"`.

Claude Code does not evaluate expressions there. A matcher is a tool name or a regex over tool names: `Edit|Write`, `Bash`, `*`. The current strings match no tool, so these never run:
- `biome-format.js`. The README calls it the reason Prettier was dropped.
- `check-console-log.js`, after edits.
- `suggest-compact.js`.
- The pre-push reminder.
- `log-pr-url.js`.

Only the hooks with `"*"` run: SessionStart, PreCompact, SessionEnd and Stop.

**Fix:** use `"matcher": "Edit|Write"` and `"matcher": "Bash"`. Do any argument filtering inside the script, which reads the hook's JSON from stdin.

### Hooks read data that isn't there

- `evaluate-session.js` reads `process.env.CLAUDE_TRANSCRIPT_PATH`.
- `suggest-compact.js` reads `CLAUDE_SESSION_ID`.

Claude Code sets neither. A hook gets `session_id` and `transcript_path` as JSON on stdin. As a result:
- Continuous learning always exits at "no transcript".
- The compact counter keys on `process.ppid`, leaving one stray temp file per process.

**Fix:** read stdin, as the Claude Code hook docs describe.

### The pre-push guard is only a reminder

It prints to stderr and exits 0. On exit 0 the message is not shown to the model, so it is neither a guard nor a reminder.

**Fix:** to stop pushes to `main`, exit with code 2, which blocks the call and shows the reason. Better still, protect `main` on GitHub, which also covers people.

## 2. The rules contradict the project (medium)

`CLAUDE.md` says it wins. The model still reads every rule file, and each contradiction costs attention and sometimes compliance. The problems:
- **`rules/hooks.md`** describes hooks that don't exist here: tmux, a Zed review on push, a doc blocker, Prettier, `tsc` after every edit. The README says each was dropped or rewritten. Delete the file, or rewrite it to list the real hooks.
- **`rules/git-workflow.md`:**
  - It says "Attribution disabled globally via ~/.claude/settings.json". That is a personal setting stated as a project fact.
  - It asks for 80 % coverage, while `CLAUDE.md` splits tests by what they touch.
  - Its commit format drops the scope that `CLAUDE.md` requires.
- **`rules/testing.md`** (80 % everywhere) and **`rules/coding-style.md`** (Prettier) contradict `CLAUDE.md`, as the README itself admits.

Overriding a contradiction from another file is weaker than removing it. Edit the vendored copies, and record the edit in the README's "changed from upstream" table, as was already done for the hooks.

## 3. Context weight (medium)

- **Unrelated skills.** `skills/clickhouse-io` has nothing to do with Next.js + Supabase. Every skill's description is loaded into every session, so unrelated skills dilute selection. Drop it, and check the other vendored skills the same way.
- **Session files with no content.** `SessionEnd` writes a placeholder file to `~/.claude/sessions` every day with "[Session context goes here]", and nothing ever fills it in. `SessionStart` then loads that file back. Either write real content (the last commits and open TODOs) or remove both hooks.
- **Prompt modes nothing uses.** Nothing in the repo or the commands references the three prompt modes in `contexts/`. Remove them, or document how to switch.

## 4. CI (fixed in this PR)

| Before | After |
|---|---|
| The setup action pinned pnpm `10.33.0` *and* `packageManager` pinned it, so there were two places to keep in sync. | `pnpm/action-setup` reads `packageManager`; there is one pin. |
| Node 20 in CI while current Vercel and Next defaults are 22 or newer. | Node 22. |
| No `permissions:` block, so jobs got the default token scope. | `contents: read` by default; only the deploy job may write PR comments. |
| No concurrency, so stale runs kept running on every push. | Each ref cancels its own older runs. |
| `typecheck` and `build` shared a job, so a type error hid build status and the other way round. | Separate jobs, with the Next build cache restored. |
| Playwright browsers downloaded on every e2e run. | Browsers cached by Playwright version; on a hit only the system deps install. |
| No single check to require in branch protection. | A `ci` gate job that fails if any job failed. |
| No deploy at all ("attach deploy steps here"). | `deploy.yml` runs: <ul><li>a Vercel preview per PR, with the URL commented on the PR</li><li>production after CI passes on `main`</li><li>a smoke test</li></ul> It skips cleanly while the Vercel secrets are missing, so projects made from the template stay green. |
| No dependency updates. | Dependabot (npm grouped, plus Actions) and a PR template. |

This is the same pipeline that runs in `tuma-deliveries`, minus that project's monorepo-specific jobs (the rider app bundle, the migration guard, EAS builds).

## 5. Smaller things

- The `description` keys in `settings.json` are not part of the hooks schema and are ignored. Keep them as comments in the README instead, or accept that they are documentation only.
- `.claude/package-manager.json` duplicates `packageManager` in `package.json`.
- `AGENTS.md` points to `node_modules/next/dist/docs/`, which only exists after an install. Say so, so an agent doesn't conclude the docs are missing.
- The `staging` branch is in the CI triggers, but nothing deploys it. Either add a staging deploy target (a second Vercel environment) or drop the branch from the triggers.
