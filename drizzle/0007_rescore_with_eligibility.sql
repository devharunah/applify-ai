-- Titles now match on the words that name the job, and scoring checks who may apply.
-- Old verdicts and scores were made under the looser rules, so they are cleared; the next
-- refresh filters again and the next scoring run scores again.
UPDATE "job_matches" SET "score" = NULL, "score_reason" = NULL;
