ALTER TABLE "workspace" ADD COLUMN "domain" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_domain_unique" UNIQUE("domain");--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_domain_lowercase" CHECK ("workspace"."domain" = lower("workspace"."domain"));