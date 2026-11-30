// Load smoke test against a running app in mock mode with limits off:
//   MOCK_PROVIDERS=true docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d --build
//   npm run load            (E2E_BASE_URL to point elsewhere)
// Read-only endpoints get 50 connections for 10 s; /api/check (browser-text path,
// mock AI) gets 20 connections for 10 s. Prints requests/s and latency percentiles.
import autocannon from "autocannon";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const boundary = "----kavachload";
const form = (fields) =>
  Object.entries(fields)
    .map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`)
    .join("") + `--${boundary}--\r\n`;

const runs = [
  { title: "GET /api/trends?range=day", url: `${base}/api/trends?range=day&lang=hi`, connections: 50 },
  { title: "GET /api/insights?range=week", url: `${base}/api/insights?range=week`, connections: 50 },
  {
    title: "POST /api/check (mock AI)",
    url: `${base}/api/check`,
    connections: 20,
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}`, origin: base },
    body: form({ text: "Caller says he is from CBI, I am under digital arrest and must transfer money now", uiLang: "en" }),
  },
];

let failed = false;
for (const r of runs) {
  const res = await autocannon({ duration: 10, ...r });
  const errors = res.errors + res.timeouts + res.non2xx;
  failed ||= errors > 0;
  console.log(
    `${r.title.padEnd(32)} ${String(Math.round(res.requests.average)).padStart(6)} req/s   p50 ${res.latency.p50} ms   p99 ${res.latency.p99} ms   errors ${errors} / ${res.requests.total}`,
  );
}
process.exit(failed ? 1 : 0);
