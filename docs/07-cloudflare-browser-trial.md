# Running the worker on Cloudflare: result

Work item 5.5 asked for a written result: does the form-filling worker run on Cloudflare's hosted
browsers, or does it stay on a laptop?

## Result

**Not tried. The worker stays on a laptop for now.**

The trial needs a Cloudflare account that is signed in, and this build had none (`wrangler` was
not logged in and no Cloudflare token was set). Nothing below was run against Cloudflare. It is a
reading of Cloudflare's documentation on 14 December 2026, so the group can decide whether the
trial is worth an afternoon.

## What the documentation says

Cloudflare renamed Browser Rendering to **Browser Run** in April 2026.

| Question | Answer from the docs |
|---|---|
| Can it run Playwright? | Yes, through `@cloudflare/playwright`, a fork of Playwright that runs inside a Worker. The docs list API testing, the test runner and component tests as not fully supported; this worker uses none of those |
| Free plan | 10 minutes of browser time a day, 3 browsers at once |
| Paid plan | 10 browser hours a month included, then $0.09 an hour; 10 browsers at once included |
| How long can a session last? | No fixed limit while it is active; an idle session closes after one minute unless kept alive |

Sources: [limits](https://developers.cloudflare.com/browser-rendering/platform/limits/),
[pricing](https://developers.cloudflare.com/browser-run/pricing/),
[Playwright](https://developers.cloudflare.com/browser-rendering/playwright/),
[the rename](https://developers.cloudflare.com/changelog/post/2026-04-15-br-rename/),
[the fork](https://github.com/cloudflare/playwright).

## What that means for this project

- **Time is enough.** A form takes a few seconds to fill. At 15 applications a day the free
  plan's 10 minutes is likely to cover it, but that has not been measured.
- **The worker code would mostly carry over.** It already talks to the web app over HTTP and
  never opens the database or file store itself, so it can run anywhere.
- **Three things are unknown and need the trial to settle:**
  1. Whether attaching the resume works. The worker writes the file to a temporary folder first;
     a Worker has no folder, so it would have to pass the file from memory. The docs found do
     not say whether the fork supports that.
  2. Whether job sites treat Cloudflare's browsers differently. Cloudflare says its hosted
     browsers always identify themselves as bots. Forms on all three job sites carry a CAPTCHA
     service, and this product parks a job rather than get past one, so more jobs might be parked.
  3. How the pause between applications (90 seconds by default) fits a Worker's time limits. It
     would need a queue or a scheduled trigger instead of one long loop.

## If the group wants to run the trial

1. Sign in: `pnpm exec wrangler login`.
2. Add a browser binding to a new Worker and install `@cloudflare/playwright`.
3. Port `worker/run.ts` to pass the resume from memory.
4. Run it in practice mode against the made-up forms first, then one real form in dry-run.
5. Replace this page's result with what happened.

Until then: `pnpm worker` on a laptop, next to the web app, is the supported way to run it.
