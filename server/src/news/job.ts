import { isTrustedName, publisherFromUrl } from "./publishers.js";
import { dedupeKey, fetchCandidates } from "./googleNews.js";
import type { NewsStore, NewStory } from "./store.js";
import { findThumbnail } from "./thumbnail.js";
import type { Candidate, NewsWriter, PickResult } from "./types.js";

/** Today's date in India (YYYY-MM-DD): one news run per IST day. */
export function istDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export interface NewsJobDeps {
  store: NewsStore;
  writer: NewsWriter;
  perDay: number;
  fetchCandidates?: () => Promise<Candidate[]>;
  findThumbnail?: (pages: Array<string | null>) => Promise<string | null>;
  now?: () => Date;
  log?: (msg: string) => void;
  /** Pick again even if today's run already happened (operator CLI: `news pick`). */
  force?: boolean;
}

export type NewsJobOutcome =
  | { ran: false; reason: "already_ran" | "not_configured" }
  | { ran: true; status: "done" | "failed"; picked: number; candidates: number; costUsd: number; detail?: string };

/** Pure: keep valid, distinct picks, at most `perDay`; accept an article URL only if web search returned it. */
export function acceptPicks(pick: PickResult, candidates: Candidate[], perDay: number) {
  const used = new Set<number>();
  const out: Array<{ candidate: Candidate; articleUrl: string | null; source: string | null; trusted: boolean; p: PickResult["stories"][number] }> = [];
  for (const p of pick.stories) {
    const candidate = candidates[p.candidateIndex];
    if (!candidate || used.has(p.candidateIndex)) continue;
    if (!p.text.headline || !p.text.whatHappened) continue;
    // The article (or story) is about a different incident than the headline: drop it (D-71).
    if (!p.matchesHeadline) continue;
    used.add(p.candidateIndex);
    let articleUrl: string | null = null;
    try {
      const u = new URL(p.articleUrl);
      if ((u.protocol === "https:" || u.protocol === "http:") && pick.searchedUrls.has(p.articleUrl) && !u.hostname.endsWith("news.google.com")) articleUrl = p.articleUrl;
    } catch {
      /* not a URL: link to the Google News page instead */
    }
    // The publisher shown is the one whose page the link opens; with no article link we open
    // the Google News page for the candidate, so its source name is right.
    const pub = publisherFromUrl(articleUrl);
    const source = pub ? pub.name : candidate.source;
    const trusted = pub ? pub.trusted : isTrustedName(candidate.source);
    out.push({ candidate, articleUrl, source, trusted, p });
  }
  // Trusted outlets first, keeping Haiku's order within each group (Array.sort is stable).
  out.sort((a, b) => Number(b.trusted) - Number(a.trusted));
  return out.slice(0, perDay);
}

/**
 * The daily news job (D-48): Google News candidates → one Haiku + web search
 * call → up to `perDay` stories with thumbnails → Postgres. Runs at most once
 * per IST day (store.claimRun), whatever the number of app copies or restarts.
 */
export async function runNewsJob(deps: NewsJobDeps): Promise<NewsJobOutcome> {
  const log = deps.log ?? ((m) => console.log(`[news] ${m}`));
  if (!deps.writer.configured) return { ran: false, reason: "not_configured" };
  const now = deps.now?.() ?? new Date();
  const runDate = istDate(now);
  if (!deps.force && !(await deps.store.claimRun(runDate))) return { ran: false, reason: "already_ran" };

  let candidates: Candidate[] = [];
  let costUsd = 0;
  try {
    candidates = await (deps.fetchCandidates ?? (() => fetchCandidates()))();
    const recent = await deps.store.recent(new Date(now.getTime() - 7 * 86_400_000), 50);
    const seen = new Set(recent.flatMap((s) => [s.googleUrl, dedupeKey(s.title)]));
    const fresh = candidates.filter((c) => !seen.has(c.googleUrl) && !seen.has(dedupeKey(c.title)));
    // Both the Google headline and our AI headline: the article we summarised can name the incident
    // differently from the Google headline, and the AI headline is what visitors see.
    const covered = [...new Set(recent.flatMap((s) => [s.title, s.summary.headline]))];
    if (fresh.length === 0) {
      await deps.store.finishRun(runDate, { status: "done", candidates: 0, picked: 0, costUsd: 0, detail: "no candidates" });
      log(`${runDate}: no candidate headlines`);
      return { ran: true, status: "done", picked: 0, candidates: 0, costUsd: 0 };
    }
    const pick = await deps.writer.pick(fresh, covered, deps.perDay);
    costUsd = pick.usage.costUsd;
    const accepted = acceptPicks(pick, fresh, deps.perDay);
    const thumb = deps.findThumbnail ?? ((pages) => findThumbnail(pages));
    const stories: NewStory[] = [];
    // A forced extra pick on the same day goes after the stories already picked today.
    const rankOffset = recent.filter((s) => s.runDate === runDate).length;
    for (const [i, a] of accepted.entries()) {
      stories.push({
        runDate,
        rank: rankOffset + i,
        title: a.candidate.title,
        source: a.source,
        googleUrl: a.candidate.googleUrl,
        articleUrl: a.articleUrl,
        imageUrl: await thumb([a.articleUrl, a.candidate.googleUrl]),
        publishedAt: a.candidate.publishedAt,
        scamType: a.p.scamType,
        summary: a.p.text,
        model: deps.writer.model,
      });
    }
    const picked = await deps.store.insertStories(stories);
    await deps.store.finishRun(runDate, { status: "done", candidates: fresh.length, picked, costUsd });
    log(`${runDate}: ${picked} stories from ${fresh.length} headlines ($${costUsd.toFixed(4)}, ${pick.usage.webSearches} searches)`);
    return { ran: true, status: "done", picked, candidates: fresh.length, costUsd };
  } catch (err) {
    const detail = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    await deps.store.finishRun(runDate, { status: "failed", candidates: candidates.length, picked: 0, costUsd, detail }).catch(() => {});
    log(`${runDate}: failed (${detail})`);
    return { ran: true, status: "failed", picked: 0, candidates: candidates.length, costUsd, detail };
  }
}

/** Run now, then check every hour (the store makes extra checks no-ops). */
export function startNewsScheduler(deps: NewsJobDeps, everyMs = 3_600_000): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await runNewsJob(deps);
    } catch (err) {
      console.warn("[news] scheduler error:", err instanceof Error ? err.message : err);
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
