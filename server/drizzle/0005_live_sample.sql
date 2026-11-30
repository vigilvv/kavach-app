ALTER TABLE "checks" ADD COLUMN "is_live_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_events" ADD COLUMN "is_live_sample" boolean DEFAULT false NOT NULL;