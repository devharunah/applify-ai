import {
  boolean,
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

/** Until each person's data is kept apart, every signed-in person shares this one set of rows. */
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
    userId: text("user_id").notNull().default(DEFAULT_USER_ID),
    /** The structured resume. Shape: `Profile` in `src/lib/profile/schema.ts`. */
    data: jsonb("data").notNull(),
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
    userId: text("user_id").notNull().default(DEFAULT_USER_ID),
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
    ...timestamps,
  },
  (table) => [uniqueIndex("companies_platform_token_idx").on(table.platform, table.boardToken)],
);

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
    /** `null` until filters run; then `pass` or the name of the filter that dropped it. */
    filterResult: text("filter_result"),
    score: integer("score"),
    scoreReason: text("score_reason"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("jobs_platform_external_idx").on(table.platform, table.externalId)],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().default(DEFAULT_USER_ID),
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
