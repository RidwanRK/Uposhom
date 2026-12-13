ALTER TABLE "prescriptions" ADD COLUMN "scanned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Rows from before this column: a scan is saved as a draft first and confirmed later, while medicines
-- typed in by hand are created and confirmed at the same instant.
UPDATE "prescriptions" SET "scanned" = true WHERE "confirmed_at" IS NULL OR "created_at" < "confirmed_at";