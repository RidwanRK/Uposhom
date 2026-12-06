CREATE TABLE "pharmacy_order_items" (
	"order_id" text NOT NULL,
	"position" integer NOT NULL,
	"drug_brand_id" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text NOT NULL,
	"strength" text NOT NULL,
	"form" text NOT NULL,
	"unit_price_paisa" integer NOT NULL,
	"qty" integer NOT NULL,
	"available" boolean,
	CONSTRAINT "pharmacy_order_items_order_id_position_pk" PRIMARY KEY("order_id","position"),
	CONSTRAINT "pharmacy_order_items_qty" CHECK (qty > 0 AND unit_price_paisa >= 0)
);
--> statement-breakpoint
CREATE TABLE "pharmacy_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"pharmacy_id" text NOT NULL,
	"customer_user_id" text,
	"prescription_id" text,
	"fulfilment" text NOT NULL,
	"status" text NOT NULL,
	"items_total_paisa" integer NOT NULL,
	"delivery_fee_paisa" integer DEFAULT 0 NOT NULL,
	"distance_km" double precision,
	"contact_name" text,
	"contact_phone_enc" text,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"note" text,
	"handover_code" text NOT NULL,
	"code_attempts" integer DEFAULT 0 NOT NULL,
	"close_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "pharmacy_orders_status" CHECK (status IN ('REQUESTED', 'AWAITING_CUSTOMER', 'ACCEPTED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'DELIVERED', 'COLLECTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'FAILED')),
	CONSTRAINT "pharmacy_orders_fulfilment" CHECK (fulfilment IN ('DELIVERY', 'PICKUP')),
	CONSTRAINT "pharmacy_orders_money" CHECK (items_total_paisa >= 0 AND delivery_fee_paisa >= 0)
);
--> statement-breakpoint
ALTER TABLE "pharmacy_order_items" ADD CONSTRAINT "pharmacy_order_items_order_id_pharmacy_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."pharmacy_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pharmacy_orders" ADD CONSTRAINT "pharmacy_orders_pharmacy_id_pharmacies_id_fk" FOREIGN KEY ("pharmacy_id") REFERENCES "public"."pharmacies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pharmacy_orders" ADD CONSTRAINT "pharmacy_orders_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pharmacy_orders" ADD CONSTRAINT "pharmacy_orders_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pharmacy_orders_customer" ON "pharmacy_orders" USING btree ("customer_user_id","created_at");--> statement-breakpoint
CREATE INDEX "pharmacy_orders_pharmacy" ON "pharmacy_orders" USING btree ("pharmacy_id","created_at");--> statement-breakpoint
CREATE INDEX "pharmacy_orders_open" ON "pharmacy_orders" USING btree ("expires_at") WHERE status IN ('REQUESTED', 'AWAITING_CUSTOMER');