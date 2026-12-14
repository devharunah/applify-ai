# Auto AI job application

Upload a resume, answer one short questionnaire, and the app finds well-matched jobs and submits the applications for you — without stopping to ask anything along the way.

**Status:** in build. Follow progress in [05 — Build workflow](docs/05-build-workflow.md).

## How it works

1. **Read the resume** — builds a profile of skills, experience and seniority.
2. **Ask once** — a single questionnaire covers work eligibility, location, pay, availability and preferences.
3. **Find and score jobs** — from company career pages on Greenhouse, Lever and Ashby.
4. **Apply** — fills and submits the form for jobs above the match threshold.
5. **Park, don't guess** — if a form asks a legal or factual question the app cannot answer truthfully, that job is set aside for later and the run continues.
6. **Keep a record** — every answer submitted is logged and visible in a dashboard.

## Documents

| Document | What it covers |
|---|---|
| [01 — Market research](docs/01-market-research.md) | Competitors, risks, job data sources, our positioning |
| [02 — Product requirements](docs/02-product-requirements.md) | User journey, the questionnaire, requirements, the answer policy |
| [03 — Technical design](docs/03-technical-design.md) | Components, data, suggested tools, privacy |
| [04 — Roadmap](docs/04-roadmap.md) | Build phases, roles, demo script, risks |
| [05 — Build workflow](docs/05-build-workflow.md) | The 21 work items, the merge-on-green loop, and where each item stands |
| [06 — Demo guide](docs/06-demo.md) | A five-minute offline demo, step by step |
| [07 — Worker on Cloudflare: result](docs/07-cloudflare-browser-trial.md) | Not tried yet, and what the trial would need |

## Visual walkthrough

Four short HTML pages — open the first one in a browser and follow the links. The fourth is the [build plan](docs/html/build-plan.html).

| Page | What it shows |
|---|---|
| [How it works](docs/html/index.html) | The six steps, what you are asked, what happens to each job |
| [Under the hood](docs/html/under-the-hood.html) | The pipeline and how each form field is answered |
| [Tech stack](docs/html/tech-stack.html) | Next.js, Neon, OpenAI, the worker and the Claude Code harness |

## Key decisions so far

- Built with Next.js, a Neon Postgres database and the OpenAI API, deployed on Cloudflare, starting from `devharunah/claude-nextjs-supabase-template` with Supabase removed.

- Company career pages only in version 1. No LinkedIn or Indeed, because their rules prohibit automation.
- The app never invents skills or experience and never bypasses CAPTCHAs.
- Quality over volume: a match threshold and a daily cap.

## Running it

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on port 3000 |
| `pnpm verify` | Lint, typecheck, unit tests and browser tests. Run it before every push |
| `pnpm test` | Unit tests |
| `pnpm e2e` | Browser tests |
| `pnpm worker` | The application worker. Fills queued forms in dry-run; needs `WORKER_TOKEN` in `.env.local` |
| `pnpm demo app` / `seed` / `worker` | The offline demo. See [docs/06-demo.md](docs/06-demo.md) |
| `pnpm db:generate` / `db:migrate` | Create a migration after a schema change / apply migrations to Neon |

With no `.env.local` at all the app still runs: it uses a database inside `local-data/`, reads
resumes and scores jobs with basic rules instead of AI, and says so on screen.

**Real submission is off.** The worker fills forms and takes a screenshot; it presses submit only
when `ALLOW_REAL_SUBMIT=true` is set for both the web app and the worker.

This repository is public. Never commit resumes, screenshots, keys or real personal data.

## Credit

Started from [claude-nextjs-supabase-template](https://github.com/devharunah/claude-nextjs-supabase-template).
The Claude Code configuration in `.claude/` is MIT licensed work by Affaan Mustafa, from
[everything-claude-code](https://github.com/affaan-m/everything-claude-code). `DESIGN.md` comes from
[awesome-design-md](https://github.com/devharunah/awesome-design-md).

## Demo

A five-minute, fully offline demo with a made-up person and practice forms: see [docs/06-demo.md](docs/06-demo.md).
