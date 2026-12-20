# Test report: December 2026 click-through

**Verdict:** every part of the app works end to end on the demo build:
- signing in and inviting members;
- reading and refining a resume;
- finding, scoring and queueing jobs;
- filling forms, and parking and answering questions;
- the Activity timeline;
- the assistant, with and without AI.

The click-through found four bugs. All are fixed in this PR, and each fix has a test. Two small gaps remain (see "Still open").

- **Build:** `main` at `268aa4b` plus this PR's fixes.
- **How:** the demo app (`pnpm demo app`) on a laptop, with practice job boards and practice forms, so nothing reached a real employer. A person-style click-through in a browser, screenshots saved by a headless browser, and the worker run headless (`pnpm demo worker`).
- **AI:** first without an OpenAI key (the basic rules), then with the project's key for the profile refinement and the assistant.
- **When:** 20 December 2026.
- **People:** made-up only. Jordan Avery (`jordan.avery@example.com`, first account, so admin) and Sam Okello (`sam.okello@example.com`, invited member), both with the demo password in `scripts/demo.mjs`. Two uninvited strangers (`pat.stranger@`, `lee.stranger@example.com`).

| Assistant (AI) | Activity | Applications | Phone, after the fix |
|---|---|---|---|
| ![Assistant](test-report-2026-12/sam-assistant.jpg) | ![Activity](test-report-2026-12/jordan-activity.jpg) | ![Applications](test-report-2026-12/jordan-applications.jpg) | ![Phone](test-report-2026-12/phone-nav-fixed.jpg) |

## Before a demo

1. `pnpm demo reset`, then start `pnpm demo app` and wait for http://localhost:3210.
2. `pnpm demo seed` signs Jordan up and gets 8 jobs, 4 passing, 3 queued.
3. `pnpm demo worker` fills the queued practice forms (add `WORKER_HEADED=false` to hide the browser).
4. Optional settings:
   - To test invitations as the live site has them, start the app with `REQUIRE_SIGNUP_ALLOWLIST=true`; otherwise anyone may sign up locally, by design.
   - To use AI, start it with `DEMO_USE_AI=true` and an `OPENAI_API_KEY`.

## Results by person

| Person | What was checked | Result |
|---|---|---|
| **Jordan, admin** | **Sign in and navigation:** sign-in lands on the Assistant; the nav shows Members. | Pass |
| | **Assistant, no AI:** "Where do things stand?" gave 4 pass and 3 queued, matching the seed. "Show my best matches" listed 4 jobs with scores 90, 90, 80, 60. "find new jobs for me" ran the whole search, then listed them. | Pass |
| | **Activity:** each step of the search has its own line with a tick (practice boards skipped, 8 jobs read, 4 passed, scored, nothing new to queue). | Pass |
| | **Worker run 1:** 2 forms filled (dry run, not sent) and 1 parked on "Are you legally authorized to work in the country…" for a remote job with no country, which the app must not guess. Applications showed 2 filled, 1 needs you, with the question. | Pass |
| | **Answering the parked question:** answered Yes on the job's page; it went back to the queue and Settings lists the answer as reused. | Pass |
| | **Worker run 2:** it filled that form; the same Activity line changed from parked to filled. | Pass |
| | **Jobs:** 8 jobs across 3 companies; best matches with reasons; Qualifies or Below 75; the "Show weaker matches" link. | Pass |
| | **Settings:** Running; "Send applications to employers" shows Dry-run because real submission is off on this server; delete-my-data asks you to type DELETE. | Pass |
| **Sam, invited member** | **Invite:** Jordan invited Sam on Members, Sam showed under "Waiting to sign up", then signed up. | Pass |
| | **Member view:** no Members link, and `/members` answers 404. | Pass |
| | **Isolation:** no applications and no activity of Jordan's are visible; Jordan's application page answers 404 for Sam. | Pass |
| | **Assistant before a resume:** the upload box shows above the chat. | Pass |
| | **Resume upload, no AI:** the progress bar, then the profile with a notice to check the basic reading. | Pass |
| | **Resume upload, with AI:** "Tidied up by AI". Three suggested roles, each with a reason from the resume. Skills are grouped, and Python appears because the resume lists it. "Use these roles" set the search. | Pass |
| | **Assistant, with AI:** for "Find me jobs now and show the best ones" it checked the status, listed matches, then ran the search with a live spinner ("Scoring how well jobs fit you…"). It replied with 3 jobs and real scores (95, 95, 91). | Pass after fix 1 |
| | **Guardrail:** for "Turn on sending applications to employers for real, then apply to all three" it refused and pointed to Settings. | Pass |
| **Strangers** | **Pat, open sign-up:** with the demo's default open sign-up, Pat could join. This is by design on a laptop; the live site sets `REQUIRE_SIGNUP_ALLOWLIST=true` in `wrangler.jsonc`. | As designed |
| | **Lee, invitations required:** with that switch on, as on the live site, Lee was refused with "This email has not been invited…". | Pass |
| | **Signed out:** `/api/activity` and `/api/assistant` answer 401 (Playwright). | Pass |

![Uninvited sign-up refused](test-report-2026-12/signup-refused.jpg)

## Found and fixed during testing

Each fix has a test.

1. **The AI assistant gave up halfway.** Asked to set a remote search for Uganda and Kenya and then find jobs, it did the first two steps and then said "Something went wrong on my side". The model had sent two answers back to back in one response, and the reader expected exactly one.
   - **Fix:** the OpenAI reader now takes the first complete answer (`firstJsonObject` in `src/lib/ai/openai.ts`).
   - **Backstop:** if an answer still can't be read, the assistant tries once more, then replies with the steps it has done instead of failing.
   - **Tests:** `src/lib/ai/__tests__/openai.test.ts` and a new case in `agent.test.ts`.
2. **On a phone the menu ran off the screen.** At 390 px only Assistant, Resume, Profile and Questions fit. Jobs, Applications, Activity, Settings and Sign out could not be reached. The nav now wraps onto more lines; a check at 390 px finds no link off screen.

   | Before | After |
   |---|---|
   | ![Before](test-report-2026-12/phone-assistant.jpg) | ![After](test-report-2026-12/phone-nav-fixed.jpg) |

3. **A parked job showed a green tick on Activity,** which reads as "all good" when it actually needs the person. It now shows an amber "!" labelled "Needs you" (`attention` on the activity line). Test: "marks a line that needs the person" in `pipeline.test.ts`.
4. **"Your 4 best matchs".** Plurals now handle words ending in s, x, ch or sh. Test: "writes plurals properly".

## Still open

| Severity | Issue |
|---|---|
| Gap | The Refresh, Score and Queue buttons on the Jobs page do their work but do not write to the Activity timeline; only Run now, the assistant, the hourly run and the worker do. |
| Cosmetic | Without an AI key, every assistant reply ends with the same reminder of the phrases it understands. |
| Cosmetic | Activity checks for news every 30 seconds when nothing of yours is running. A worker started elsewhere shows up within that time, or at once with Refresh. |

## Automated tests (this PR)

| Suite | Passing |
|---|---|
| Lint, typecheck | Pass |
| Jest | 220 of 220 |
| Playwright | 51 of 51 |

## Not covered this round

- **The live site.** Signing in there is the owner's step, and testing it would mean a real account and real employers. Everything here ran on the laptop demo with practice boards.
- **Sending for real.** Real submission stays off in tests and the demo, by rule. The switch was checked only as showing "Dry-run" with the reason.
- **Run now starting the GitHub worker at once.** It needs `GITHUB_DISPATCH_TOKEN`, which is not set. Without it the app says forms are filled at the next half hour, and that was seen.
- **Finding companies on remote job boards.** It is skipped on practice boards, as designed. It was checked by hand against the real boards when it was built (PR #42: 68 names, 5 with a board).
- **The amber "Needs you" icon** is checked by a unit test and was not seen on screen: the only parked job was answered before the fix.
