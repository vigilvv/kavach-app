/**
 * Major, established Indian news outlets (and the government press office). News stories from
 * these are preferred: first when Haiku picks headlines and article links, then when ordering
 * the day's stories (D-71). Others are still allowed, just ranked after.
 *
 * Keys are domains; a hostname matches its domain or any subdomain (longest match wins,
 * so mumbaimirror.indiatimes.com is not reported as The Times of India).
 */
export const TRUSTED_PUBLISHERS: Record<string, string> = {
  "timesofindia.indiatimes.com": "The Times of India",
  "economictimes.indiatimes.com": "The Economic Times",
  "mumbaimirror.indiatimes.com": "Mumbai Mirror",
  "navbharattimes.indiatimes.com": "Navbharat Times",
  "thehindu.com": "The Hindu",
  "thehindubusinessline.com": "The Hindu BusinessLine",
  "hindustantimes.com": "Hindustan Times",
  "livehindustan.com": "Hindustan (Hindi)",
  "indianexpress.com": "The Indian Express",
  "newindianexpress.com": "The New Indian Express",
  "ndtv.com": "NDTV",
  "indiatoday.in": "India Today",
  "aajtak.in": "Aaj Tak",
  "livemint.com": "Mint",
  "business-standard.com": "Business Standard",
  "moneycontrol.com": "Moneycontrol",
  "news18.com": "News18",
  "deccanherald.com": "Deccan Herald",
  "deccanchronicle.com": "Deccan Chronicle",
  "tribuneindia.com": "The Tribune",
  "telegraphindia.com": "The Telegraph",
  "theprint.in": "ThePrint",
  "scroll.in": "Scroll",
  "thequint.com": "The Quint",
  "theweek.in": "The Week",
  "outlookindia.com": "Outlook",
  "firstpost.com": "Firstpost",
  "freepressjournal.in": "Free Press Journal",
  "ptinews.com": "PTI",
  "abplive.com": "ABP Live",
  "zeenews.india.com": "Zee News",
  "bhaskar.com": "Dainik Bhaskar",
  "jagran.com": "Dainik Jagran",
  "amarujala.com": "Amar Ujala",
  "lokmat.com": "Lokmat",
  "manoramaonline.com": "Malayala Manorama",
  "onmanorama.com": "Onmanorama",
  "mathrubhumi.com": "Mathrubhumi",
  "eenadu.net": "Eenadu",
  "anandabazar.com": "Anandabazar Patrika",
  "dinamalar.com": "Dinamalar",
  "pib.gov.in": "PIB (Government of India)",
};

/** Outlet names as Google News writes them, for ranking headlines that have no article link yet. */
const TRUSTED_NAMES = new Set(Object.values(TRUSTED_PUBLISHERS).map((n) => n.toLowerCase()));

export interface Publisher {
  /** Display name: the outlet's name if known, else the bare domain (e.g. "the420.in"). */
  name: string;
  trusted: boolean;
}

/** Publisher of the page a link actually opens. Null for anything that isn't an http(s) URL. */
export function publisherFromUrl(url: string | null | undefined): Publisher | null {
  if (!url) return null;
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    host = u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  let best: string | null = null;
  for (const domain of Object.keys(TRUSTED_PUBLISHERS)) {
    if ((host === domain || host.endsWith(`.${domain}`)) && (!best || domain.length > best.length)) best = domain;
  }
  return best ? { name: TRUSTED_PUBLISHERS[best]!, trusted: true } : { name: host, trusted: false };
}

/** Is a Google News source name (e.g. "The Hindu") one of the trusted outlets? */
export function isTrustedName(name: string | null | undefined): boolean {
  return Boolean(name && TRUSTED_NAMES.has(name.trim().toLowerCase()));
}

/** Short list for the news prompt. */
export const TRUSTED_NAMES_FOR_PROMPT = [...new Set(Object.values(TRUSTED_PUBLISHERS))].join(", ");
