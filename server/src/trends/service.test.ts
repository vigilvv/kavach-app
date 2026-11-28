import { describe, expect, it } from "vitest";
import { buildTrendItems, topicList } from "./service.js";

describe("buildTrendItems", () => {
  const counts = { digital_arrest: 72, otp_kyc: 50, job_task: 50, upi_refund: 3 };

  it("sorts by count, includes zero-count types, never lists 'other'", () => {
    const items = buildTrendItems(counts, "en");
    expect(items).toHaveLength(14);
    expect(items[0]).toMatchObject({ id: "digital_arrest", count: 72, title: "Digital arrest", highStakes: true, icon: "badge" });
    expect(items.map((i) => i.count)).toEqual([...items.map((i) => i.count)].sort((a, b) => b - a));
    expect(items.some((i) => i.id === "other")).toBe(false);
    expect(items.at(-1)!.count).toBe(0);
  });

  it("filters by topic, limits, and localises text", () => {
    const jobs = buildTrendItems(counts, "hi", "jobs_investment");
    expect(jobs.map((i) => i.id).sort()).toEqual(["investment_trading", "job_task"]);
    expect(jobs[0]!.topicName).toBe("नौकरी और निवेश");
    expect(buildTrendItems(counts, "ta", undefined, 5)).toHaveLength(5);
    expect(buildTrendItems(counts, "ta")[0]!.redFlags).toHaveLength(3);
  });

  it("lists the 11 real topics (not 'other')", () => {
    expect(topicList("en")).toHaveLength(11);
    expect(topicList("en").map((t) => t.id)).not.toContain("other");
  });
});
