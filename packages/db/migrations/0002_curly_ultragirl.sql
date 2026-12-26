CREATE TABLE "qr_designs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"smart_link_id" uuid NOT NULL,
	"configuration" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_designs_smart_link_id_unique" UNIQUE("smart_link_id")
);
--> statement-breakpoint
ALTER TABLE "qr_designs" ADD CONSTRAINT "qr_designs_smart_link_id_smart_links_id_fk" FOREIGN KEY ("smart_link_id") REFERENCES "public"."smart_links"("id") ON DELETE no action ON UPDATE no action;