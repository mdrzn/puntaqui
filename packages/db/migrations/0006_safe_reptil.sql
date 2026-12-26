ALTER TABLE "jobs" ADD COLUMN "deduplication_key" text;--> statement-breakpoint
ALTER TABLE "scan_events" ADD COLUMN "config_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
WITH ranked AS (
	SELECT id,
	       type,
	       row_number() OVER (PARTITION BY type ORDER BY created_at, id) AS position
	FROM jobs
	WHERE status IN ('queued', 'running')
	  AND type IN ('analytics.aggregate_day', 'analytics.cleanup', 'auth.cleanup_sessions')
)
UPDATE jobs
SET deduplication_key = CASE WHEN ranked.position = 1 THEN 'recurring:' || ranked.type ELSE NULL END,
	status = CASE WHEN ranked.position = 1 THEN jobs.status ELSE 'done' END,
	finished_at = CASE WHEN ranked.position = 1 THEN jobs.finished_at ELSE now() END,
	locked_at = CASE WHEN ranked.position = 1 THEN jobs.locked_at ELSE NULL END,
	locked_by = CASE WHEN ranked.position = 1 THEN jobs.locked_by ELSE NULL END,
	last_error = CASE WHEN ranked.position = 1 THEN jobs.last_error ELSE 'Superseded duplicate recurring job during migration' END
FROM ranked
WHERE jobs.id = ranked.id;--> statement-breakpoint
CREATE INDEX "abuse_reports_status_created_idx" ON "abuse_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_workspace_time_idx" ON "audit_events" USING btree ("workspace_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_entity_idx" ON "audit_events" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "destination_versions_destination_created_idx" ON "destination_versions" USING btree ("destination_id","created_at");--> statement-breakpoint
CREATE INDEX "destination_versions_safety_expiry_idx" ON "destination_versions" USING btree ("safety_status","safety_expires_at");--> statement-breakpoint
CREATE INDEX "jobs_running_locked_at_idx" ON "jobs" USING btree ("status","locked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_active_deduplication_key_idx" ON "jobs" USING btree ("deduplication_key") WHERE "jobs"."deduplication_key" IS NOT NULL AND "jobs"."status" IN ('queued', 'running');--> statement-breakpoint
WITH ranked AS (
	SELECT id,
	       row_number() OVER (PARTITION BY smart_link_id ORDER BY started_at DESC, id DESC) AS position
	FROM manual_overrides
	WHERE status = 'active'
)
UPDATE manual_overrides
SET status = 'ended', ended_at = now()
FROM ranked
WHERE manual_overrides.id = ranked.id AND ranked.position > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "manual_overrides_one_active_idx" ON "manual_overrides" USING btree ("smart_link_id") WHERE "manual_overrides"."status" = 'active';--> statement-breakpoint
CREATE INDEX "redirect_hosts_status_idx" ON "redirect_hosts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "routing_rules_smart_link_id_idx" ON "routing_rules" USING btree ("smart_link_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "smart_links_workspace_status_idx" ON "smart_links" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "workspace_members_user_id_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "workspaces_owner_user_id_idx" ON "workspaces" USING btree ("owner_user_id");--> statement-breakpoint
ALTER TABLE "abuse_reports" ADD CONSTRAINT "abuse_reports_status_check" CHECK ("abuse_reports"."status" IN ('open', 'reviewing', 'resolved', 'dismissed'));--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_type_check" CHECK ("audit_events"."actor_type" IN ('user', 'system', 'admin'));--> statement-breakpoint
ALTER TABLE "destination_versions" ADD CONSTRAINT "destination_versions_safety_status_check" CHECK ("destination_versions"."safety_status" IN ('pending', 'safe', 'unsafe', 'review_required', 'check_failed', 'stale'));--> statement-breakpoint
ALTER TABLE "destination_versions" ADD CONSTRAINT "destination_versions_http_status_check" CHECK ("destination_versions"."http_status" IS NULL OR ("destination_versions"."http_status" >= 100 AND "destination_versions"."http_status" <= 599));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_status_check" CHECK ("jobs"."status" IN ('queued', 'running', 'done', 'failed'));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_attempts_check" CHECK ("jobs"."attempts" >= 0);--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_max_attempts_check" CHECK ("jobs"."max_attempts" > 0);--> statement-breakpoint
ALTER TABLE "manual_overrides" ADD CONSTRAINT "manual_overrides_status_check" CHECK ("manual_overrides"."status" IN ('active', 'ended'));--> statement-breakpoint
ALTER TABLE "manual_overrides" ADD CONSTRAINT "manual_overrides_ending_mode_check" CHECK ("manual_overrides"."ending_mode" IN ('until_disabled', 'until_instant', 'until_next_rule'));--> statement-breakpoint
ALTER TABLE "manual_overrides" ADD CONSTRAINT "manual_overrides_ends_at_check" CHECK (("manual_overrides"."ending_mode" = 'until_instant' AND "manual_overrides"."ends_at" IS NOT NULL) OR ("manual_overrides"."ending_mode" <> 'until_instant' AND "manual_overrides"."ends_at" IS NULL));--> statement-breakpoint
ALTER TABLE "redirect_hosts" ADD CONSTRAINT "redirect_hosts_type_check" CHECK ("redirect_hosts"."type" IN ('free_shared', 'premium_shared', 'custom'));--> statement-breakpoint
ALTER TABLE "redirect_hosts" ADD CONSTRAINT "redirect_hosts_status_check" CHECK ("redirect_hosts"."status" IN ('active', 'disabled', 'suspended'));--> statement-breakpoint
ALTER TABLE "routing_rules" ADD CONSTRAINT "routing_rules_type_check" CHECK ("routing_rules"."type" IN ('weekly', 'date_range'));--> statement-breakpoint
ALTER TABLE "scan_events" ADD CONSTRAINT "scan_events_config_revision_check" CHECK ("scan_events"."config_revision" >= 0);--> statement-breakpoint
ALTER TABLE "scan_events" ADD CONSTRAINT "scan_events_source_check" CHECK ("scan_events"."source" IN ('qr', 'direct', 'unknown'));--> statement-breakpoint
ALTER TABLE "smart_links" ADD CONSTRAINT "smart_links_status_check" CHECK ("smart_links"."status" IN ('draft', 'published', 'paused', 'archived'));--> statement-breakpoint
ALTER TABLE "smart_links" ADD CONSTRAINT "smart_links_config_revision_check" CHECK ("smart_links"."config_revision" >= 0);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_status_check" CHECK ("users"."status" IN ('active', 'suspended'));--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_role_check" CHECK ("workspace_members"."role" IN ('owner'));--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_status_check" CHECK ("workspaces"."status" IN ('active', 'billing_blocked', 'suspended'));
