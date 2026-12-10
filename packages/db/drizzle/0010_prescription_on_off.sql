ALTER TABLE "dose_events" ADD COLUMN "on_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "stopped_at" timestamp with time zone;