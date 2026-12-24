CREATE TABLE "join_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"user_id" uuid NOT NULL,
	"icon" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"declined_at" timestamp with time zone
);
--> statement-breakpoint
DROP INDEX "invite_place_code";--> statement-breakpoint
ALTER TABLE "calls" ADD COLUMN "list_position" integer;--> statement-breakpoint
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_request_per_group" ON "join_requests" USING btree ("group_id","user_id");--> statement-breakpoint
CREATE INDEX "requests_by_user" ON "join_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "requests_per_name" ON "join_requests" USING btree ("group_id",lower("name"));--> statement-breakpoint
ALTER TABLE "invite_places" DROP COLUMN "code";