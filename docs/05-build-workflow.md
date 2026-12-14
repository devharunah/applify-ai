# 05 — Build workflow

How the work is organised and shipped. The product is built as 21 small work items. Each one is a single pull request that goes through the same loop and is merged as soon as its checks pass.

## 1. The loop for every work item

```mermaid
flowchart LR
    A[Branch] --> B[Build with tests]
    B --> C[pnpm verify locally]
    C --> D[Open pull request]
    D --> E{Checks green?}
    E -- No --> B
    E -- Yes --> F[Merge immediately]
    F --> G[Cloudflare deploys]
    G --> H[Next item]
```

1. **Branch** from `main`, named after the item, for example `feat/1.2-resume-parser`.
2. **Build** it. Start with `/plan`; use `/tdd` for logic and `/e2e` for screens.
3. **Verify locally** with `pnpm verify` (lint, types, unit tests, browser tests).
4. **Open a pull request** that says what the item does and how it was checked.
5. **Merge as soon as it is green.** Squash merge, delete the branch. No waiting for a further go-ahead.
6. **Deploy** happens on merge to `main`.
7. **Move to the next item.** Items are done in order; each builds on the last.

## 2. What "green" means

| Situation | The gate |
|---|---|
| GitHub Actions runs | All CI jobs pass (lint, typecheck and build, unit tests, E2E) |
| GitHub Actions cannot start | `pnpm verify` passes locally, and the output is pasted into the pull request |

**Why the second row exists.** GitHub Actions is free for public repositories and metered for private ones. This repository is public, so CI runs for free. The fallback is there for the days GitHub Actions is down or unavailable.

Because the repository is public: never commit resumes, keys or real personal data.

## 3. What still waits for a person

Merging is automatic on green. These are not:

- Providing secrets: the OpenAI key, Cloudflare login, Neon connection string.
- Turning on **real submissions** to employers (item 4.3 ships it switched off).
- Anything that costs money beyond free tiers.
- Choosing the `DESIGN.md` and the starting list of companies.
- Filling real employers' forms, even in dry-run (see section 4a).

## 4. Work items

### Stage 0 — Foundation
| # | Item | Done when |
|---|---|---|
| 0.1 | Create the repository from the template. Remove Supabase, rename, fill in `CLAUDE.md`, add the chosen `DESIGN.md` and `.mcp.json` | `pnpm verify` passes on a clean clone |
| 0.2 | Neon and Drizzle: the six tables, migrations, a development branch of the database | Migrations run; a test reads and writes a row |
| 0.3 | Cloudflare deploy: OpenNext adapter, `wrangler`, private R2 bucket, deploy on merge | The home page loads at a live address |

### Stage 1 — Resume to profile
| # | Item | Done when |
|---|---|---|
| 1.1 | Resume upload page; file saved to R2 | A PDF and a DOCX upload and can be read back |
| 1.2 | Resume parser: OpenAI with a fixed schema → profile row | Five sample resumes parse to the expected fields |
| 1.3 | Profile review screen: view, edit, save | Edits persist after reload |
| 1.4 | One-time questionnaire → answer bank | Every question in the requirements saves and reloads |

### Stage 2 — Find and match
| # | Item | Done when |
|---|---|---|
| 2.1 | Job ingester for Greenhouse, Lever and Ashby; company seed list | Jobs from all three land in one table with no duplicates |
| 2.2 | Hard filters: location, eligibility, pay, exclusions | Tests cover each filter |
| 2.3 | AI scoring and a ranked jobs page with reasons | A test profile gets a sensible ranked list |

### Stage 3 — Apply in dry-run
| # | Item | Done when |
|---|---|---|
| 3.1 | Field classifier: known, draftable, demographic, risky | Tests prove every risky example is parked, none guessed |
| 3.2 | Greenhouse adapter: read the form's questions, fill it in Playwright, screenshot, **no submit** | Ten real forms filled correctly |
| 3.3 | Worker loop: apply queue, daily cap, spacing, parking with a reason | A run of mixed jobs ends with each one filled or parked |

### Stage 4 — Submit and dashboard
| # | Item | Done when |
|---|---|---|
| 4.1 | Dashboard: submitted, parked, skipped; answer log and screenshot per application | Every dry-run result is visible |
| 4.2 | Answer a parked question later; it joins the answer bank | The same question is filled automatically next time |
| 4.3 | Real submit behind a switch (off by default), pause button, delete-my-data | One real application sent end to end, with the group's agreement |

### Stage 5 — More sites and demo
| # | Item | Done when |
|---|---|---|
| 5.1 | Lever adapter | Ten real forms filled in dry-run |
| 5.2 | Ashby adapter | Ten real forms filled in dry-run |
| 5.3 | Sign-in with Better Auth (only if more than one person will use it) | Two users see only their own data |
| 5.4 | Sample resume, seeded data and a rehearsed demo run | The demo script in the roadmap runs without a hitch |
| 5.5 | Try the worker on Cloudflare Browser Rendering | A written result: works, or stays on a laptop and why |

## 4a. Where each item stands (14 December 2026)

Every item below except 5.5 was merged through its own pull request with CI green.
"Merged" means the code and its tests are in `main`. Several "done when" tests in the tables above
ask for more than that, and this table says plainly which were not met.

| # | State | What the "done when" still lacks |
|---|---|---|
| 0.1, 0.2 | Merged | Nothing |
| 0.3 | Merged | Not deployed: no Cloudflare login. The Worker bundle builds in CI; no live address exists |
| 1.1, 1.3, 1.4 | Merged | Nothing |
| 1.2 | Merged | The OpenAI path is tested with a stand-in only: no key was available. The rule-based reader is what ran |
| 2.1 | Merged | Nothing. Checked live: 3,580 jobs from 32 real boards, no duplicates |
| 2.2 | Merged | Nothing |
| 2.3 | Merged | AI scoring untested with a real key; rule-based scoring is what ran |
| 3.1 | Merged | Nothing |
| 3.2 | Merged | **No real form was filled.** On 8 real Greenhouse forms the fields were located (128 of 130) without typing. Filling is proven on a practice form only |
| 3.3 | Merged | Run end to end against practice forms only |
| 4.1, 4.2 | Merged | Nothing |
| 4.3 | Merged, switched off | **No real application was sent**, by design: that needs the group's agreement |
| 5.1 | Merged | Questions were read from 6 real Lever pages without typing. No real form was filled |
| 5.2 | Merged | Questions were read from 4 of 6 real Ashby pages without typing. No real form was filled |
| 5.3 | Merged | Better Auth sign-in replaced the shared password, and each person's resume, answers, scores and applications are kept apart. Proven by unit tests with two people in one database and a browser test with two accounts. Not yet tried on the live site |
| 5.4 | Merged | Rehearsed with the worker's browser hidden; not yet watched with it visible |
| 5.5 | Not tried | No Cloudflare login. See `07-cloudflare-browser-trial.md` |

Typing a made-up person's details into real employers' forms, even without submitting, sends
data to those employers' systems (several upload the resume the moment it is attached). That is
why it was left for the group to decide rather than done during the build.

## 5. Milestones

| After stage | What can be shown |
|---|---|
| 0 | A live, empty app that deploys itself |
| 1 | Upload a resume, see your profile, answer once |
| 2 | A ranked list of real jobs for that profile |
| 3 | Watch a real form fill itself, without submitting |
| 4 | The whole product, end to end |
| 5 | Three job sites and a polished demo |
