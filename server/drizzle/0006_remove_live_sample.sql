DELETE FROM "checks" WHERE "is_live_sample";--> statement-breakpoint
DELETE FROM "provider_events" WHERE "is_live_sample";--> statement-breakpoint
ALTER TABLE "checks" DROP COLUMN "is_live_sample";--> statement-breakpoint
ALTER TABLE "provider_events" DROP COLUMN "is_live_sample";
