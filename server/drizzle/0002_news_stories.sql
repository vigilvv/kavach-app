CREATE TABLE "news_runs" (
	"run_date" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"candidates" integer DEFAULT 0 NOT NULL,
	"picked" integer DEFAULT 0 NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"detail" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "news_stories" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_date" text NOT NULL,
	"rank" integer NOT NULL,
	"title" text NOT NULL,
	"source" text,
	"google_url" text NOT NULL,
	"article_url" text,
	"image_url" text,
	"published_at" timestamp with time zone NOT NULL,
	"scam_type" text NOT NULL,
	"summary" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_translations" (
	"story_id" integer NOT NULL,
	"lang" text NOT NULL,
	"content" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "news_translations_story_id_lang_pk" PRIMARY KEY("story_id","lang")
);
--> statement-breakpoint
ALTER TABLE "news_translations" ADD CONSTRAINT "news_translations_story_id_news_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."news_stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "news_stories_google_url_idx" ON "news_stories" USING btree ("google_url");--> statement-breakpoint
CREATE INDEX "news_stories_published_idx" ON "news_stories" USING btree ("published_at");