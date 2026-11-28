/** Simple line icons for scam types (names come from server/src/scams/taxonomy.ts). */
const PATHS: Record<string, string> = {
  badge: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3zm0 6v4m0 3h.01",
  package: "M3 7l9-4 9 4-9 4-9-4zm0 0v10l9 4 9-4V7M12 11v10",
  upi: "M4 7h16v10H4zM8 11h3m-3 2h5M16 10l2 2-2 2",
  key: "M15 7a4 4 0 11-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0115 7z",
  screen: "M3 5h18v11H3zM8 20h8M12 16v4M10 9l4 2-4 2V9z",
  headset: "M4 14v-2a8 8 0 0116 0v2M4 14h3v5H4zm13 0h3v5h-3z",
  briefcase: "M3 8h18v11H3zM8 8V5h8v3M3 13h18",
  chart: "M4 19h16M6 15l4-4 3 3 5-6M15 8h3v3",
  rupee: "M7 5h10M7 9h10M7 5c5 0 5 8 0 8l7 6",
  family: "M8 8a2 2 0 100-4 2 2 0 000 4zm8 0a2 2 0 100-4 2 2 0 000 4zM4 20v-5a4 4 0 018 0v5m0-5a4 4 0 018 0v5",
  "eye-off": "M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c5 0 8.5 4 9.5 6a12 12 0 01-2.6 3.4M6.6 6.6C4.6 7.9 3.2 10 2.5 12c1 2 4.5 6 9.5 6 1.6 0 3-.4 4.3-1",
  gift: "M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0m5 0c2-4 6-3 5 0",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  sim: "M7 3h7l4 4v14H7zM10 11h5v6h-5z",
  help: "M12 21a9 9 0 100-18 9 9 0 000 18zm-2.5-11.5a2.5 2.5 0 114 2c-.9.6-1.5 1-1.5 2.5M12 17h.01",
};

export function ScamIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.help} />
    </svg>
  );
}
