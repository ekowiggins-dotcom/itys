ALTER TYPE "public"."notification_type" ADD VALUE 'friend_waiting' BEFORE 'review_needed';--> statement-breakpoint
ALTER TABLE "join_requests" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "join_requests" ADD COLUMN "place_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_place_id_invite_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."invite_places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_request_id_join_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."join_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_waiter_per_place" ON "join_requests" USING btree ("place_id") WHERE "join_requests"."declined_at" IS NULL;--> statement-breakpoint
CREATE INDEX "ready_by_group" ON "join_requests" USING btree ("group_id","ready_at") WHERE "join_requests"."ready_at" IS NOT NULL AND "join_requests"."declined_at" IS NULL;