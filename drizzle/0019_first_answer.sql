ALTER TABLE "members" ADD COLUMN "has_answered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Preserve existing answers when enabling name corrections on an existing database.
UPDATE "members" m SET "has_answered" = true
WHERE EXISTS (
  SELECT 1 FROM "picks" p JOIN "calls" c ON c."id" = p."call_id"
  WHERE p."user_id" = m."user_id" AND c."group_id" = m."group_id"
) OR EXISTS (
  SELECT 1 FROM "votes" v JOIN "calls" c ON c."id" = v."call_id"
  WHERE v."user_id" = m."user_id" AND c."group_id" = m."group_id"
);
