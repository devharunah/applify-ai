// The rehearsed demo, in three commands. It runs entirely on this computer with a made-up
// person, made-up companies and practice forms: nothing is sent to any employer.
//
//   pnpm demo app      start the web app in demo mode on http://localhost:3210
//   pnpm demo seed     upload the sample resume, answer the questions, find, score and queue jobs
//   pnpm demo worker   run the worker with a visible browser against the practice forms
//   pnpm demo reset    delete the demo's data and start clean
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const PORT = "3210";
const APP_URL = `http://localhost:${PORT}`;
// A made-up value that only guards this throwaway demo server on this computer.
const TOKEN = "demo-local-worker-token";
// The made-up demo person. These values only open the throwaway demo database on this computer.
const DEMO_USER = {
  name: "Jordan Avery",
  email: "jordan.avery@example.com",
  password: "demo-only-password-1234",
};

const appEnv = {
  ...process.env,
  PORT,
  DATABASE_URL: "",
  OPENAI_API_KEY: process.env.DEMO_USE_AI === "true" ? (process.env.OPENAI_API_KEY ?? "") : "",
  ALLOW_REAL_SUBMIT: "",
  JOB_FEEDS: "fixtures",
  LOCAL_DB_DIR: "local-data/demo-db",
  LOCAL_FILES_DIR: "local-data/demo-files",
  WORKER_TOKEN: TOKEN,
  BETTER_AUTH_SECRET: "demo-only-secret-for-the-throwaway-demo-server-0123456789",
  RESEND_API_KEY: "",
  SIGNUP_ALLOWED_EMAILS: "",
};

function run(command, env) {
  const child = spawn(command, { stdio: "inherit", shell: true, env });
  child.on("exit", (code) => process.exit(code ?? 0));
}

let cookie = "";

/** Signs the demo person up (or in, on a second run) and keeps the session cookie. */
async function signIn() {
  const send = (path, data) =>
    fetch(`${APP_URL}/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL },
      body: JSON.stringify(data),
    });
  let response = await send("sign-up/email", DEMO_USER);
  if (!response.ok) {
    response = await send("sign-in/email", {
      email: DEMO_USER.email,
      password: DEMO_USER.password,
    });
  }
  if (!response.ok) throw new Error(`Could not sign the demo person in (${response.status})`);
  cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

async function post(path, body) {
  const response = await fetch(`${APP_URL}${path}`, {
    method: "POST",
    body,
    redirect: "manual",
    headers: { cookie },
  });
  const to = response.headers.get("location") ?? "";
  if (response.status !== 303) throw new Error(`${path} answered ${response.status}`);
  return new URL(to, APP_URL);
}

async function seed() {
  await signIn();
  console.log(`0. Signed in as ${DEMO_USER.email} (a made-up person).`);

  const resume = new FormData();
  resume.set(
    "resume",
    new Blob([readFileSync("fixtures/sample-resume.pdf")], { type: "application/pdf" }),
    "sample-resume.pdf",
  );
  const uploaded = await post("/api/resume", resume);
  if (uploaded.searchParams.get("error")) throw new Error(uploaded.searchParams.get("error"));
  console.log("1. Uploaded the sample resume (Jordan Avery, a made-up person).");

  const answers = new FormData();
  for (const [key, value] of Object.entries({
    work_countries: "Kenya, Uganda",
    needs_sponsorship: "no",
    work_mode: "Any",
    willing_to_relocate: "no",
    target_roles: "Software Engineer, Backend Engineer, Full-Stack Engineer",
    employment_type: "Full-time",
    expected_salary_answer: "Negotiable, based on the full package",
    notice_period: "One month",
    over_18: "yes",
    consent_privacy_notices: "yes",
    background_check_ok: "yes",
    daily_limit: "15",
    min_match_score: "75",
  })) {
    answers.set(key, value);
  }
  const saved = await post("/api/questions", answers);
  if (saved.searchParams.get("missing"))
    throw new Error(`Questions still missing: ${saved.searchParams.get("missing")}`);
  console.log("2. Answered the questionnaire, once.");

  const refreshed = await post("/api/jobs/refresh", new FormData());
  console.log(
    `3. Found ${refreshed.searchParams.get("refreshed")} open jobs on three practice job boards.`,
  );

  const scored = await post("/api/jobs/score", new FormData());
  console.log(`4. Scored ${scored.searchParams.get("scored")} jobs that passed the filters.`);

  const queued = await post("/api/applications/queue", new FormData());
  console.log(`5. Queued ${queued.searchParams.get("queued")} matching jobs.`);
  console.log(
    `\nOpen ${APP_URL}/jobs and sign in as ${DEMO_USER.email} with the demo password in scripts/demo.mjs.`,
  );
  console.log("Then run: pnpm demo worker");
}

const command = process.argv[2];

if (command === "app") {
  run("pnpm exec next dev", appEnv);
} else if (command === "worker") {
  run("pnpm exec tsx worker/index.ts", {
    ...process.env,
    APP_URL,
    WORKER_TOKEN: TOKEN,
    WORKER_PRACTICE: "true",
    WORKER_HEADED: process.env.WORKER_HEADED ?? "true",
    WORKER_SPACING_SECONDS: process.env.WORKER_SPACING_SECONDS ?? "4",
    ALLOW_REAL_SUBMIT: "",
  });
} else if (command === "seed") {
  seed().catch((error) => {
    console.error(
      `Seeding failed: ${error.message}\nIs the demo app running? Start it with: pnpm demo app`,
    );
    process.exit(1);
  });
} else if (command === "reset") {
  for (const folder of ["local-data/demo-db", "local-data/demo-files"])
    rmSync(folder, { recursive: true, force: true });
  console.log("Demo data deleted. Stop and restart the demo app before seeding again.");
} else {
  console.log("Usage: pnpm demo app | seed | worker | reset");
  process.exit(1);
}
