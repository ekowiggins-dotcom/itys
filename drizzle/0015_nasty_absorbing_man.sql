CREATE TABLE "friend_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"text" text NOT NULL,
	"kind" "call_kind" NOT NULL,
	"options" jsonb,
	"lock_at" timestamp with time zone NOT NULL,
	"event_at" timestamp with time zone NOT NULL,
	"list" text
);
--> statement-breakpoint
ALTER TABLE "friend_drafts" ADD CONSTRAINT "friend_drafts_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friend_drafts" ADD CONSTRAINT "friend_drafts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "friend_drafts_owner" ON "friend_drafts" USING btree ("group_id","author_id");