CREATE TABLE "discovery_checks" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"hint" text,
	"platform" "platform",
	"board_token" text,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "source" text DEFAULT 'seed' NOT NULL;