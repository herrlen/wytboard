CREATE TYPE "public"."board_version_kind" AS ENUM('auto', 'manual', 'before_restore');--> statement-breakpoint
CREATE TABLE "board_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"state" "bytea" NOT NULL,
	"kind" "board_version_kind" NOT NULL,
	"label" text,
	"created_by" text,
	"shape_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"thread_id" uuid,
	"shape_id" text,
	"x" double precision DEFAULT 0 NOT NULL,
	"y" double precision DEFAULT 0 NOT NULL,
	"body" text NOT NULL,
	"author_id" text,
	"guest_id" text,
	"guest_name" text,
	"mentions" text[] DEFAULT '{}'::text[] NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "board_version" ADD CONSTRAINT "board_version_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_version" ADD CONSTRAINT "board_version_same_workspace" FOREIGN KEY ("board_id","workspace_id") REFERENCES "public"."board"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_same_workspace" FOREIGN KEY ("board_id","workspace_id") REFERENCES "public"."board"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_thread" FOREIGN KEY ("thread_id") REFERENCES "public"."comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_version_workspace_id_board_id_created_at_index" ON "board_version" USING btree ("workspace_id","board_id","created_at");--> statement-breakpoint
CREATE INDEX "comment_workspace_id_board_id_created_at_index" ON "comment" USING btree ("workspace_id","board_id","created_at");