ALTER TABLE "prescription_items" ADD COLUMN "dose_times" jsonb;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "quick_take" boolean DEFAULT false NOT NULL;