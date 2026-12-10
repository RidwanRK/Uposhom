DROP INDEX "pharmacy_orders_open";--> statement-breakpoint
ALTER TABLE "pharmacy_orders" ADD COLUMN "code_locked_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "pharmacy_orders_open" ON "pharmacy_orders" USING btree ("expires_at") WHERE status IN ('REQUESTED', 'AWAITING_CUSTOMER', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP');