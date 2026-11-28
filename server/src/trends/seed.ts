import { sql } from "drizzle-orm";
import { db } from "../db/client.js";

/** Relative share of checks per scam type in the demo data (roughly reflects reported scam mix). */
const WEIGHTS: Array<[string, number]> = [
  ["digital_arrest", 0.14], ["upi_refund", 0.12], ["otp_kyc", 0.12], ["job_task", 0.1], ["investment_trading", 0.1],
  ["courier_parcel", 0.07], ["fake_customer_care", 0.06], ["loan_app", 0.06], ["family_emergency", 0.05], ["lottery_prize", 0.05],
  ["utility_bill", 0.05], ["telecom_disconnect", 0.04], ["remote_access", 0.03], ["sextortion", 0.03],
];
const PER_DAY = 420;

/**
 * Seed a year of realistic demo checks (is_seed = true) so trend counts aren't
 * empty on a fresh install. Runs once: skipped if seed rows already exist.
 * The UI and README say that counts include demo data.
 */
export async function seedDemoTrends(): Promise<number> {
  const existing = await db.execute<{ e: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM checks WHERE is_seed) AS e`);
  if (existing.rows[0]?.e) return 0;
  const values = sql.join(WEIGHTS.map(([id, w]) => sql`(${id}, ${w}::float8)`), sql`, `);
  const res = await db.execute(sql`
    INSERT INTO checks (scam_type, verdict, language, tiers_used, latency_ms, cost_inr, is_seed, created_at)
    SELECT t.id,
      (ARRAY['scam','scam','scam','likely_scam'])[1 + floor(random() * 4)::int],
      (ARRAY['hi','hi','hi','hi','en','en','en','bn','ta','te','mr','gu','kn','ml','pa','or','ur','as'])[1 + floor(random() * 18)::int],
      ARRAY['transcribe','understand','judges','writer']::text[],
      1500 + floor(random() * 2500)::int,
      round((0.02 + random() * 0.3)::numeric, 3)::real,
      true,
      CASE WHEN d.d = 0
        THEN now() - random() * (now() - (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'))
        ELSE now() - make_interval(days => d.d) - random() * interval '1 day' END
    FROM (VALUES ${values}) AS t(id, w)
    CROSS JOIN generate_series(0, 364) AS d(d)
    CROSS JOIN LATERAL generate_series(1, greatest(1, round(t.w * ${PER_DAY} * (0.5 + 0.5 * (365 - d.d) / 365.0) * (0.75 + random() * 0.5))::int)) AS n(n)
  `);
  return res.rowCount ?? 0;
}
