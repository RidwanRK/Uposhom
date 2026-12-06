CREATE TABLE "pharmacy_daily_stats" (
	"pharmacy_id" text NOT NULL,
	"day" date NOT NULL,
	"drug_brand_id" text DEFAULT '' NOT NULL,
	"shown" integer DEFAULT 0 NOT NULL,
	"missed" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "pharmacy_daily_stats_pharmacy_id_day_drug_brand_id_pk" PRIMARY KEY("pharmacy_id","day","drug_brand_id")
);
--> statement-breakpoint
ALTER TABLE "pharmacy_daily_stats" ADD CONSTRAINT "pharmacy_daily_stats_pharmacy_id_pharmacies_id_fk" FOREIGN KEY ("pharmacy_id") REFERENCES "public"."pharmacies"("id") ON DELETE cascade ON UPDATE no action;