ALTER TABLE "application_answers" ADD COLUMN "required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "application_answers" ADD COLUMN "options" jsonb;