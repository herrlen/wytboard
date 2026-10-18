CREATE TABLE "pending_registration" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"token_hash" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pending_registration_email_unique" UNIQUE("email"),
	CONSTRAINT "pending_registration_tokenHash_unique" UNIQUE("token_hash"),
	CONSTRAINT "pending_registration_email_lowercase" CHECK ("pending_registration"."email" = lower("pending_registration"."email"))
);
--> statement-breakpoint
CREATE INDEX "pending_registration_expires_at_index" ON "pending_registration" USING btree ("expires_at");