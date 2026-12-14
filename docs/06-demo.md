# Demo guide

A five-minute run of the whole product on one laptop. It uses a made-up person (Jordan Avery),
three made-up companies and practice forms that copy the structure of real Greenhouse, Lever and
Ashby forms. **Nothing is sent to any employer**, and it needs no accounts, keys or internet.

This was rehearsed end to end on 14 December 2026 with the commands below, with one difference:
the worker's browser was hidden. Run it once with the browser visible before presenting.

## Before the audience arrives

Open three terminals in the project folder.

```powershell
pnpm install
```

```powershell
pnpm exec playwright install chromium
```

```powershell
pnpm demo reset
```

Terminal 1, and leave it running:

```powershell
pnpm demo app
```

Wait for `Ready`, then open <http://localhost:3210>. It shows the sign-in page. Step 2 creates the
made-up demo account; sign in with `jordan.avery@example.com` and the demo-only password in
`scripts/demo.mjs`.

## The run

| Step | Say | Do |
|---|---|---|
| 1 | "A job form asks the same twenty questions every time." | Show the sign-in page |
| 2 | "You give it your resume and answer some questions once." | Terminal 2: `pnpm demo seed`. It prints six lines: signed in as the demo person, resume uploaded, questions answered, 8 jobs found, 4 scored, 3 queued |
| 3 | "It read the resume into a profile." | Open **Profile** |
| 4 | "These are the only questions it will ever ask up front." | Open **Questions** |
| 5 | "It found jobs on company career pages and ranked them, with a reason for each." | Open **Jobs**. Three qualify; one is below the line; the filters list shows what was dropped and why |
| 6 | "Now it applies. Watch the browser." | Terminal 3: `pnpm demo worker`. A browser opens and fills three forms, a few seconds apart |
| 7 | "Two went through. One it refused to guess." | Open **Applications**: 2 *Filled, not sent*, 1 *Needs you* |
| 8 | "Every answer is on record, with where it came from." | Open a filled one: the answer log and the screenshot |
| 9 | "This one asked whether I may work in the job's country, and the listing only said Remote. It did not guess." | Open the *Needs you* one, choose an answer, press **Save and requeue** |
| 10 | "I answered once. It carries on." | Terminal 3: `pnpm demo worker` again. Applications now shows 3 *Filled, not sent* |
| 11 | "You can stop it, and you can delete everything." | Open **Settings** |

Close with the four things that make it different: it asks once, it prefers a few good matches to
many poor ones, it never guesses, and it keeps a full record.

## Good to know

- The worker prints `Practice mode` and `Dry-run: nothing will be submitted` when it starts. In
  practice mode it cannot submit, whatever else is set.
- Scores come from basic rules unless an OpenAI key is set. To demo with AI, put `OPENAI_API_KEY`
  in your environment and start the app with `DEMO_USE_AI=true`. That path has not been rehearsed.
- To run it again from the top: stop the app, `pnpm demo reset`, start the app, `pnpm demo seed`.
- `WORKER_SPACING_SECONDS` sets the pause between forms in the demo (4 by default; 90 in normal use).
- The demo keeps its data in `local-data/demo-db` and `local-data/demo-files`, separate from
  anything else on the laptop.

## If something goes wrong on the day

| What you see | What to do |
|---|---|
| `Seeding failed ... Is the demo app running?` | Terminal 1 is not ready yet. Wait for `Ready` and run `pnpm demo seed` again |
| `Queued 0 matching jobs` | The demo was already seeded. `pnpm demo reset`, restart the app, seed again |
| The browser does not open | Run `pnpm exec playwright install chromium` |
| Port 3210 is taken | Close the other demo app, or the program using that port |
