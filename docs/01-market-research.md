# 01 — Market research

*Researched 14 December 2026. Prices and features change often; anything marked **unverified** was not confirmed on the vendor's own page.*

## 1. The problem

Applying for jobs is repetitive. Every application asks for the same details (contact info, work history, work authorisation, salary expectations) in a slightly different form. Job seekers spend hours retyping what is already on their resume.

Our idea: upload a resume once, answer a short questionnaire once, and let the app find suitable jobs and submit the applications.

## 2. Who it is for

| User | What they want |
|---|---|
| Active job seeker (employed or not) | More good applications sent with less time spent |
| Recent graduate | Help working out which roles fit their level |
| Career changer | Matching on transferable skills, not just job titles |

## 3. What already exists

The category is crowded. There are two kinds of product:

- **Autofill** — fills the form, the user reviews and clicks submit.
- **Auto-apply** — the software submits on the user's behalf. This is what we are building.

| Product | Kind | Reported price | Notes |
|---|---|---|---|
| Simplify | Autofill + tracker | Free, with a paid tier | User approves each application |
| LazyApply | Auto-apply (browser extension) | About $99–$999 per year; up to 150 applications/day on the top tier | Bulk volume; reported LinkedIn account risk; no free trial |
| Sonara | Auto-apply | About $20–24 per month | Finds and applies in the background |
| JobCopilot | Auto-apply + career tools | About $8.90/week or from €9.99/month; up to 20 matches/day | Also resume builder, cover letters, tracker, interview prep |
| AIApply | Auto-apply + career tools | About $29–30/month; auto-apply sold separately on credits | Limited free plan |
| LoopCV | Auto-apply + recruiter emails | Free tier (10 applications), paid from about €9.99/month | Only one of these with a free tier |
| Chrome autofill extensions (dozens) | Autofill | Mostly free or cheap | Claim support for Greenhouse, Lever, Workday |
| `applyagent`, `autoply` (open source) | Auto-apply | Free | Browser automation with a dry-run mode and auto-submit off by default |

All prices in this table are **unverified**: they come from comparison articles, most of them written by competing vendors, and the sources disagree with each other. Check each vendor's pricing page before quoting any figure in the presentation.

## 4. Risks seen in the market

### Platform rules
- LinkedIn's user agreement prohibits third-party automation, and LinkedIn can restrict, suspend or close accounts that use it. It offers no official way for an outside product to submit applications.
- Reported restrictions range from a temporary pause on Easy Apply to full account loss. The often-quoted figure that 23% of extension users are restricted within 90 days comes from a vendor and is **unverified**.
- **Our response:** v1 does not touch LinkedIn or Indeed. It applies on company career pages only.

### Employer backlash
- Greenhouse survey (about 1,350 recruiters and hiring managers): 87% of employers have seen applicants use new tactics to get past screening; 55% have seen candidates claim skills they do not have.
- About 90% of US employers believe they may have rejected real candidates because the application looked fake or AI-generated.
- Robert Half survey (2,000 hiring managers): 67% of US HR leaders say reviewing AI-generated applications has slowed hiring.
- These are vendor-sponsored surveys, so treat the exact percentages as indicative.
- **Our response:** fewer, better-matched applications; answers grounded in the real resume; nothing invented.

### Wrong answers
- We found no reliable data on how often auto-apply tools submit wrong answers. It is an obvious risk (a wrong visa or salary answer is a false statement to an employer) but we cannot put a number on it.
- **Our response:** the app never guesses on legal or factual questions. See the answer policy in [02-product-requirements.md](02-product-requirements.md).

### Personal data
- A resume plus work-authorisation and demographic answers is sensitive data. Any stored copy needs protecting, and the user must be able to delete it.

## 5. Where the jobs come from

| Source | Access | Status |
|---|---|---|
| Greenhouse job boards | Public feed, no key needed | **Checked live** — returned jobs |
| Lever postings | Public feed, no key needed | **Checked live** — returned jobs |
| Ashby job boards | Public feed, no key needed | **Checked live** — returned jobs |
| Adzuna API | Developer key | **Unverified** — terms and limits not confirmed |
| JSearch (via RapidAPI) | Key; small free allowance, paid tiers | **Unverified** — exact limits not confirmed |

One important finding: the three feeds are public for **reading** jobs, but their official endpoints for **submitting** an application need the employer's own key (confirmed for Greenhouse and Ashby; Lever not confirmed). So the app must fill in the public application web form the same way a person would. Details are in [03-technical-design.md](03-technical-design.md).

## 6. Gaps and our positioning

| What competitors do | What we do instead |
|---|---|
| Compete on volume ("150 applications a day") | Apply only above a match threshold, with a daily cap |
| Run inside the user's LinkedIn session | Company career pages only |
| Either ask for approval every time, or submit anything | Ask once up front; park the risky ones without interrupting |
| Little visibility into what was sent | A log of every answer submitted, per application |

One-line pitch: **"Upload your resume, answer once, and get a short list of well-matched applications sent for you — with a record of exactly what was said."**

## 7. Still to verify

- Live pricing on each competitor's own site.
- Adzuna and JSearch terms, limits and cost.
- Whether Lever's application endpoint needs a key.
- How often Greenhouse, Lever and Ashby forms show a CAPTCHA (affects how many jobs get parked).
- The terms of use of each careers platform regarding automated submissions.
- Any independent data on wrong answers from auto-apply tools.

## 8. Sources

- [Simplify — best AI auto-apply tools 2026](https://simplify.jobs/blog/best-ai-auto-apply-tools-2026)
- [Jobscan — auto-apply job tools](https://jobscan.co/blog/auto-apply-job-tools)
- [Kickresume — best AI auto-apply tools](https://www.kickresume.com/en/help-center/best-ai-auto-apply-tools/)
- [BestJobSearchApps — 7 automated job application services compared](https://bestjobsearchapps.com/articles/en/7-automated-job-application-services-2026-pricing-features-risks-compared)
- [LoopCV — JobCopilot alternatives](https://blog.loopcv.pro/jobcopilot-alternatives/)
- [LoopCV — auto-apply tools by price](https://blog.loopcv.pro/auto-apply-tools-by-price/)
- [topai.tools — LazyApply vs LoopCV](https://topai.tools/compare/lazyapply-com-vs-loopcv)
- [Resumly — pricing comparison](https://resumly.ai/pricing)
- [LinkedIn Help — automated activity](https://www.linkedin.com/help/linkedin/answer/90586)
- [LinkedIn Help — prohibited software and extensions](https://www.linkedin.com/help/linkedin/answer/a1341387)
- [Scoutify — is Easy Apply automation safe?](https://scoutify.com/blog/linkedin-auto-apply/)
- [scale.jobs — LazyApply risk profile](https://scale.jobs/blog/lazyapply-risk-profile-banned-linkedin)
- [HR Dive — candidates' AI usage is obscuring their viability](https://www.hrdive.com/news/job-candidates-ai-usage-is-obscuring-their-viability-report-finds/875232/)
- [Staffing Industry Analysts — 67% of HR leaders say AI applications slow hiring](https://www.staffingindustry.com/news/global-daily-news/67-of-hr-leaders-say-ai-generated-applications-slow-hiring)
- [HR Brew — AI slop applications](https://www.hr-brew.com/stories/ai-slop-applications-cost-enterprise-ta-teams)
- [Greenhouse — Job Board API](https://developers.greenhouse.io/job-board.html)
- [Ashby — creating a custom careers page](https://developers.ashbyhq.com/docs/creating-a-custom-careers-page)
- [Lever — Postings API](https://github.com/lever/postings-api)
- [JobsPipe — is the JSearch API free?](https://jobspipe.dev/answers/is-jsearch-api-free)
- [applyagent on PyPI](https://pypi.org/project/applyagent/)
- [autoply on GitHub](https://github.com/khrees/autoply)
