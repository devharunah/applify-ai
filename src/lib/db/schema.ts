import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export * from "./auth-schema";

/**
 * Rows written before sign-in existed carry this id. The first account created takes them
 * over (`claimUnownedData` in `src/lib/auth/claim.ts`). Nothing new is written with it.
 */
export const DEFAULT_USER_ID = "default";

export const platformEnum = pgEnum("platform", ["greenhouse", "lever", "ashby"]);

export const applicationStatusEnum = pgEnum("application_status", [
  "queued",
  "filling",
  "dry_run",
  "submitted",
  "parked",
  "failed",
]);

export const fieldClassEnum = pgEnum("field_class", ["known", "draftable", "demographic", "risky"]);

export const answerSourceEnum = pgEnum("answer_source", ["questionnaire", "later"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const profile = pgTable(
  "profile",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** The structured resume. Shape: `Profile` in `src/lib/profile/schema.ts`. */
    data: jsonb("data").notNull(),
    /** The resume as first read, before the AI tidy-up (`src/lib/resume/refine.ts`). */
    rawData: jsonb("raw_data"),
    /** Skill groups and suggested roles from the tidy-up. Shape: `Refinement`. */
    refinement: jsonb("refinement"),
    resumeKey: text("resume_key"),
    resumeFilename: text("resume_filename"),
    /** How `data` was produced: `ai`, `offline` (no OpenAI key) or `none` (could not read the file). */
    parseMethod: text("parse_method"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [uniqueIndex("profile_user_idx").on(table.userId)],
);

export const answers = pgTable(
  "answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** Stable key such as `needs_sponsorship`, or a normalised question for later answers. */
    key: text("key").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    source: answerSourceEnum("source").notNull().default("questionnaire"),
    ...timestamps,
  },
  (table) => [uniqueIndex("answers_user_key_idx").on(table.userId, table.key)],
);

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    platform: platformEnum("platform").notNull(),
    boardToken: text("board_token").notNull(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    /** "seed": the starting list in code. "discovered": found through a remote job board. */
    source: text("source", { enum: ["seed", "discovered"] })
      .notNull()
      .default("seed"),
    ...timestamps,
  },
  (table) => [uniqueIndex("companies_platform_token_idx").on(table.platform, table.boardToken)],
);

/**
 * Company names seen on remote job boards, and whether each has a public Greenhouse, Lever or
 * Ashby board. Every name is checked once; `checkedAt` null means not checked yet.
 */
export const discoveryChecks = pgTable("discovery_checks", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  /** The board's own short name for the company, when it gave one. */
  hint: text("hint"),
  platform: platformEnum("platform"),
  boardToken: text("board_token"),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    platform: platformEnum("platform").notNull(),
    externalId: text("external_id").notNull(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    location: text("location"),
    remote: boolean("remote").notNull().default(false),
    description: text("description").notNull().default(""),
    payMin: integer("pay_min"),
    payMax: integer("pay_max"),
    payCurrency: text("pay_currency"),
    applyUrl: text("apply_url").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("jobs_platform_external_idx").on(table.platform, table.externalId)],
);

/**
 * How one job fits one person. Jobs are public and shared; whether a job passes someone's
 * filters, and how well it scores against their resume, is theirs alone.
 */
export const jobMatches = pgTable(
  "job_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    /** `pass` or the name of the filter that dropped the job. No row means not filtered yet. */
    filterResult: text("filter_result").notNull(),
    score: integer("score"),
    scoreReason: text("score_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("job_matches_user_job_idx").on(table.userId, table.jobId)],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    status: applicationStatusEnum("status").notNull().default("queued"),
    parkReason: text("park_reason"),
    parkQuestion: text("park_question"),
    screenshotKey: text("screenshot_key"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [uniqueIndex("applications_user_job_idx").on(table.userId, table.jobId)],
);

export const applicationAnswers = pgTable("application_answers", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id")
    .notNull()
    .references(() => applications.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  fieldType: text("field_type").notNull(),
  /** Whether the form insists on an answer, and the choices it offers, so a parked question can be asked properly later. */
  required: boolean("required").notNull().default(false),
  options: jsonb("options").$type<string[]>(),
  classification: fieldClassEnum("classification").notNull(),
  answer: text("answer"),
  /** Where the answer came from: `profile`, `answers`, `ai`, or `none` when parked. */
  source: text("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activityStatusEnum = pgEnum("activity_status", ["started", "done", "failed"]);

/**
 * What the app is doing and has done, for the Activity page: one row per step of a run, and one
 * per form the worker handles. `userId` null marks a shared step (finding or refreshing jobs),
 * which everyone may see; anything about a person's own jobs carries their id.
 */
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id"),
    runId: text("run_id").notNull(),
    step: text("step").notNull(),
    status: activityStatusEnum("status").notNull(),
    message: text("message").notNull(),
    detail: jsonb("detail"),
    ...timestamps,
  },
  (table) => [index("activity_user_idx").on(table.userId, table.createdAt)],
);

/** The assistant chat, per person. Cleared from the Assistant page, and deleted with the person. */
export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    /** The steps shown with an assistant reply: tool, label, status and one-line result. */
    steps: jsonb("steps"),
    ...timestamps,
  },
  (table) => [index("assistant_messages_user_idx").on(table.userId, table.createdAt)],
);
