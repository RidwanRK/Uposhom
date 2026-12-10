ALTER TABLE "dose_events" DROP CONSTRAINT "dose_events_meal";--> statement-breakpoint
ALTER TABLE "prescription_items" DROP CONSTRAINT "prescription_items_meal";--> statement-breakpoint
ALTER TABLE "dose_events" ADD CONSTRAINT "dose_events_meal" CHECK (meal_relation IN ('AC', 'PC', 'WITH_MEAL', 'NONE', 'BEFORE_SLEEP', 'AFTER_WAKING'));--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_meal" CHECK (meal_relation IN ('AC', 'PC', 'WITH_MEAL', 'NONE', 'BEFORE_SLEEP', 'AFTER_WAKING'));