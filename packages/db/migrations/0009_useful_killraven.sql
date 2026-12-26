CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"original_filename" text NOT NULL,
	"storage_name" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"checksum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_storage_name_unique" UNIQUE("storage_name"),
	CONSTRAINT "assets_purpose_check" CHECK ("assets"."purpose" IN ('qr_logo')),
	CONSTRAINT "assets_byte_size_check" CHECK ("assets"."byte_size" > 0)
);
--> statement-breakpoint
ALTER TABLE "qr_designs" ADD COLUMN "logo_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_workspace_purpose_idx" ON "assets" USING btree ("workspace_id","purpose");--> statement-breakpoint
ALTER TABLE "qr_designs" ADD CONSTRAINT "qr_designs_logo_asset_id_assets_id_fk" FOREIGN KEY ("logo_asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;