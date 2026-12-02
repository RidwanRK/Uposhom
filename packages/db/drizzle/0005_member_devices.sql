CREATE TABLE "member_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"profile_id" text NOT NULL,
	"created_by" text,
	"also_sees" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pair_hash" text,
	"pair_expires_at" timestamp with time zone,
	"refresh_hash" text,
	"refresh_expires_at" timestamp with time zone,
	"paired_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_devices" ADD CONSTRAINT "member_devices_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_devices" ADD CONSTRAINT "member_devices_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_devices_profile" ON "member_devices" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "member_devices_pair" ON "member_devices" USING btree ("pair_hash") WHERE pair_hash IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "member_devices_refresh" ON "member_devices" USING btree ("refresh_hash") WHERE refresh_hash IS NOT NULL;