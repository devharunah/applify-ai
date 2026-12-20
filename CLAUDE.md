@AGENTS.md

# CLAUDE.md

## Project context

**Applify AI** reads a job seeker's resume, asks one short questionnaire, then finds
well-matched jobs on company career pages and submits the applications without interrupting them.

Read `docs/02-product-requirements.md` for what it must do, `docs/03-technical-design.md` for how,
and `docs/05-build-workflow.md` for the work items and the merge-on-green loop.

**Stack**

- Framework: Next.js 16, App Router
- Language: TypeScript, strict
- UI: React 19, Tailwind CSS v4 through PostCSS. Look and feel follows `DESIGN.md`
- Data: Neon Postgres through Drizzle
- AI: OpenAI API, structured outputs
- Hosting: Cloudflare Workers through OpenNext; files in R2
- Form filling: a separate Node worker using Playwright, in `worker/`
- Package manager: pnpm, pinned in `packageManager`

**Layout**

| Path | What lives there |
|---|---|
| `src/app/` | Routes, layouts and pages |
| `src/lib/` | Pure modules shared by the web app and the worker |
| `src/lib/env.ts` | `requireEnv`. Every environment variable goes through it |
| `src/lib/db/` | Schema and `getDb()` |
| `src/lib/storage/` | `getFileStore()`: R2 on Cloudflare, `local-data/files` elsewhere |
| `src/proxy.ts` | The sign-in gate (cookie check only). Next.js 16 calls middleware `proxy` |
| `src/lib/auth/` | Better Auth (`auth.ts`), `requireUser()` / `userFromRequest()`, the worker's bearer token |
| `worker/` | The application agent: one adapter per job site in `worker/adapters/`. Never imported by `src/app/`. It reaches the app only through `/api/worker/*` |
| `src/lib/apply/` | Deciding what goes in each form field (`plan.ts`, `rules.ts`), the queue, and parked questions |
| `src/lib/jobs/`, `src/lib/match/` | Job feeds, then hard filters and scoring |
| `fixtures/forms/`, `fixtures/feeds/` | Made-up practice forms and job feeds. Tests and the demo use these, never real sites |
| `scripts/` | The demo (`demo.mjs`) and read-only live checks, run by hand |
| `docs/` | Planning documents and the HTML walkthrough |
| `DESIGN.md` | The design system. Use the tokens in `src/app/globals.css`, never raw hex values |
| `next.config.ts` | Next config. Typed, and where `typedRoutes` and `typedEnv` are switched on |
| `eslint.config.ts` | ESLint flat config. TypeScript, loaded through `jiti` |
| `e2e/` | Playwright. Anything that renders or fetches belongs here |
| `**/__tests__/` | Jest. Pure modules only |
| `.claude/` | The Claude Code harness. See `.claude/README.md` |

## Rules this product never breaks

- Never state a skill, qualification or number of years the resume does not support.
- Never guess a legal or factual answer. Park the job instead.
- Never solve or bypass a CAPTCHA. Park the job instead.
- Never automate LinkedIn or Indeed.
- Real submission is off unless `ALLOW_REAL_SUBMIT=true` for both the web app and the worker. On the live site both come from the GitHub repository variable `ALLOW_REAL_SUBMIT`. Even then a person's forms are sent only after they turn on "Send applications to employers" in Settings (`maySubmitFor`). Tests never set it.
- Submit is pressed once and never retried. An unconfirmed submit is never offered a retry.
- Tests and the demo never open a real job site: they serve `fixtures/forms/` in its place.
- The worker is only ever sent to a job site's own host. A feed entry pointing elsewhere is parked.
- An answer about one particular job is never reused for another (`isJobSpecific`).
- One person never sees or uses another's data. Every read or write of `profile`, `answers`,
  `applications` or `job_matches` filters by the signed-in person's `userId`; the worker uses the
  owner of the application it holds. `jobs` and `companies` are the only shared tables.
- This repository is public. Never commit resumes, screenshots, keys or real personal data.
  Use the made-up sample person in `fixtures/`.

## Environment

Never read `process.env` directly. Call `requireEnv` from `src/lib/env.ts`, so a missing variable
fails at the point of use with a message naming the variable and pointing at `.env.example`.

Add every new variable to `.env.example` in the same commit as the code that reads it. A variable
that only exists in someone's `.env.local` does not exist.

`DATABASE_URL` and `OPENAI_API_KEY` are server only. If a file that reads them is reachable from a
client component, they ship to the browser.

## Database

`getDb()` from `src/lib/db` is the only way to reach the database. With `DATABASE_URL` set it talks
to Neon; without it, it opens an embedded Postgres (PGlite) under `local-data/`, which is how
development, Jest and CI run with no credentials. Neon's HTTP driver has no interactive
transactions, so do not use `db.transaction`.

Change `src/lib/db/schema.ts`, run `pnpm db:generate`, and commit the new file in `drizzle/`. The
embedded database applies migrations on start; Neon gets them from `pnpm db:migrate`.

## TypeScript

`strict` is on, and so are the flags `strict` leaves out. The ones that change how you write code:

| Flag | What it costs you |
|---|---|
| `noUncheckedIndexedAccess` | `arr[0]` and `record[key]` come back `T \| undefined`. Narrow before use |
| `exactOptionalPropertyTypes` | `{ a?: string }` will not accept `{ a: undefined }`. Omit the key instead |
| `noPropertyAccessFromIndexSignature` | Index signatures need brackets: `process.env["CI"]`, never `process.env.CI` |
| `verbatimModuleSyntax` | Type-only imports must say `import type`. No exceptions |
| `noUnusedLocals`, `noUnusedParameters` | An unused binding fails the build. Prefix with `_` if it has to stay |
| `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride` | Every branch returns, every case breaks, every override is declared |

Biome's `useLiteralKeys` is off in `biome.json` because it is the exact inverse of
`noPropertyAccessFromIndexSignature`: it rewrites `process.env["CI"]` back to `process.env.CI`,
which the compiler then rejects. The compiler flag wins, so the lint rule goes. Do not switch it
back on without removing the compiler flag in the same commit.

`typedRoutes` generates route types into `.next/types`, so a bad `Link href` is a compile error.
`experimental.typedEnv` types the variables the dev server loaded. Both write into `.next/types`,
which a clean clone does not have, so `pnpm typecheck` runs `next typegen` first. That is why the
script is not a bare `tsc --noEmit`: without it, CI would typecheck a project whose route and env
types do not exist yet and pass for the wrong reason.

`next-env.d.ts` is generated and git-ignored, on Next's own instruction. Never edit it, and never
commit it back.

## The test split

This is the line that decides where a test goes:

- **Jest** covers pure modules. No DOM that matters, no network. A test that needs tables opens
  the in-memory database with `createLocalDb()`. Jest runs in Node by default; a component test
  starts with `/** @jest-environment jsdom */`.
- **Playwright** covers anything that renders, fetches or runs on the server. It boots the real
  app, so it is the only place that can prove a Server Action actually runs. A `"use server"`
  module typechecks cleanly and still fails the first time a person presses submit.

Jest and Playwright both claim `*.spec.ts` by default. `jest.config.cjs` ignores `e2e/`
explicitly. Without that, Jest collects the Playwright suite, finds no browser, and reports a wall
of failures that look like the unit tests broke. **Name unit tests `*.test.ts`.**

## Before you push

```bash
pnpm verify
```

That chains lint, typecheck, Jest and Playwright. Do not push if any step fails. Keep the branch
buildable at every commit.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>
```

Types: `feat`, `fix`, `style`, `refactor`, `test`, `chore`, `docs`, `perf`, `ci`, `revert`.

Subject line in imperative mood, lowercase, no trailing period, 72 characters at most. Breaking
changes take a `!` after the type or scope and a `BREAKING CHANGE:` footer.

Commit early and often. One logical change per commit, never unrelated changes bundled together.

## Branches

Never push to `main`. Everything goes through a PR, and `main` stays deployable.

```
<type>/<short-description>
```

CI runs on every PR and must be green before merge. Once it is green, merge at once (squash) and
move to the next work item. If GitHub Actions cannot run, a passing local `pnpm verify`, pasted into
the PR, is the gate.

## CI/CD

| Workflow | When | What |
|---|---|---|
| `ci.yml` | Every PR, pushes to `main` and `staging` | Lint, typecheck, unit tests, build and Playwright run as parallel jobs. Require the single `ci` gate check in branch protection |
| `deploy.yml` | After CI passes on `main` | Applies database migrations, builds the Worker with OpenNext, deploys to Cloudflare, then checks `/api/health` |
| `apply.yml` | Every 30 minutes, or by hand | Runs the application worker against the live app until the queue is empty or 25 minutes pass. Skips until the `WORKER_TOKEN` repository secret is set. Logs outcomes only, never job titles, because the log is public |
| `dependabot.yml` | Weekly | Grouped npm minor and patch updates, and GitHub Actions updates |

Setup is shared through `.github/actions/setup`, which installs pnpm from `packageManager` and Node 22.

`pnpm cf:build` does not finish on Windows without Developer Mode, because OpenNext creates
symlinks. The `cloudflare build` CI job is the proof that the Worker bundle builds.

To turn deploys on (each of these needs a person):
1. Create the R2 bucket: `pnpm exec wrangler r2 bucket create auto-ai-job-application-files`.
2. Add the repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `DATABASE_URL`.
3. Set the Worker's own secrets with `pnpm exec wrangler secret put <NAME>`: `DATABASE_URL`,
   `OPENAI_API_KEY`, `WORKER_TOKEN`, `BETTER_AUTH_SECRET`, `SIGNUP_ALLOWED_EMAILS`, and
   `RESEND_API_KEY` for password-reset email.

Until the Cloudflare secrets exist, the deploy job skips and stays green. The deployed app answers
503 to everything but `/api/health` until `BETTER_AUTH_SECRET` is set, and nobody can create an
account there until `SIGNUP_ALLOWED_EMAILS` lists them, so it is never open to the public by accident.

## Sign-in

Better Auth, email and password, users stored in the same database (`src/lib/db/auth-schema.ts`).
`src/proxy.ts` only checks that a session cookie exists; the check that counts is `requireUser()`
in the `(app)` layout and `userFromRequest()` at the top of every API route that touches data. A
new route that skips it is open to anyone holding any cookie. Passwords are hashed with PBKDF2
through Web Crypto (`src/lib/auth/password.ts`) because Better Auth's default scrypt can exceed a
Cloudflare Worker's CPU limit. Email verification is off: Resend's shared sender only reaches the
Resend account owner until a domain is verified.

Who may sign up: anyone an admin invited on the Members page (`src/lib/auth/members.ts`, the
`invites` table), plus any email in `SIGNUP_ALLOWED_EMAILS`. The first account is the admin; the
`role` column on `user` is ours, never written by Better Auth, so sign-up cannot set it.

## What the harness adds

`.claude/` carries subagents, slash commands, skills, rules and hooks, vendored from
[everything-claude-code](https://github.com/devharunah/everything-claude-code). Read
`.claude/README.md` for what is there and what was changed from upstream.

**This file wins.** Where a vendored rule disagrees with anything above, the text here is the
answer. The vendored rules were written for a general audience and know nothing about this
project.
