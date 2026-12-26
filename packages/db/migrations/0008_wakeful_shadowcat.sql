CREATE TABLE "safety_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"destination_id" uuid NOT NULL,
	"destination_version_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"status" text NOT NULL,
	"threat_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checked_url_hash" text NOT NULL,
	"failure_reason" text,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"response_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "safety_checks_status_check" CHECK ("safety_checks"."status" IN ('safe', 'unsafe', 'review_required', 'check_failed'))
);
--> statement-breakpoint
ALTER TABLE "safety_checks" ADD CONSTRAINT "safety_checks_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_checks" ADD CONSTRAINT "safety_checks_destination_version_id_destination_versions_id_fk" FOREIGN KEY ("destination_version_id") REFERENCES "public"."destination_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "safety_checks_version_checked_idx" ON "safety_checks" USING btree ("destination_version_id","checked_at");--> statement-breakpoint
CREATE INDEX "safety_checks_status_checked_idx" ON "safety_checks" USING btree ("status","checked_at");
--> statement-breakpoint
-- Retire the invite-beta syntactic trust shortcut. Existing compiled configs
-- are invalidated before the new code can serve them, and every current
-- immutable version enters the real background pipeline.
UPDATE "destination_versions"
SET "safety_status" = 'pending',
    "safety_checked_at" = NULL,
    "safety_expires_at" = NULL;
--> statement-breakpoint
UPDATE "smart_links"
SET "compiled_config" = NULL,
    "config_revision" = "config_revision" + 1,
    "updated_at" = now();
--> statement-breakpoint
INSERT INTO "jobs" (
  "type", "deduplication_key", "payload", "status", "run_at", "max_attempts"
)
SELECT
  'destination.safety_check',
  'safety:' || dv."id"::text,
  jsonb_build_object(
    'destinationId', d."id"::text,
    'destinationVersionId', dv."id"::text
  ),
  'queued',
  now(),
  5
FROM "destinations" d
JOIN "destination_versions" dv ON dv."id" = d."current_version_id"
ON CONFLICT DO NOTHING;
