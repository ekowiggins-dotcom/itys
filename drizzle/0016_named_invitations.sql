CREATE TABLE "invite_places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token" text,
	"code" text,
	"user_id" uuid,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "invite_places_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "calls" ADD COLUMN "subject_place_id" uuid;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "named_invites" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invite_places" ADD CONSTRAINT "invite_places_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite_places" ADD CONSTRAINT "invite_places_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invite_place_name" ON "invite_places" USING btree ("group_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "invite_place_owner" ON "invite_places" USING btree ("group_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invite_place_code" ON "invite_places" USING btree ("group_id","code");--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_subject_place_id_invite_places_id_fk" FOREIGN KEY ("subject_place_id") REFERENCES "public"."invite_places"("id") ON DELETE no action ON UPDATE no action;