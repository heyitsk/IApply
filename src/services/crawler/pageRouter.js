/**
 * Smart link picker — scores all links on a page and
 * selects the most relevant ones for understanding
 * what a company does.
 */

import { normalizeUrl } from "./utils.js";

// Keywords indicating a page is relevant to company description
const HIGH_VALUE_KEYWORDS = [
  "about",
  "product",
  "products",
  "solution",
  "solutions",
  "platform",
  "service",
  "services",
  "what-we-do",
  "how-it-works",
  "features",
  "mission",
  "vision",
  "story",
  "technology",
  "use-case",
  "use-cases",
  "overview",
  "who-we-are",
  "our-work",
  "capabilities",
];

// Keywords indicating a page is irrelevant — skip these
const BLACKLIST_KEYWORDS = [
  "login",
  "signin",
  "signup",
  "register",
  "careers",
  "jobs",
  "blog",
  "news",
  "press",
  "legal",
  "privacy",
  "terms",
  "cookie",
  "contact",
  "support",
  "help",
  "faq",
  "docs",
  "documentation",
  "pricing",
  "partners",
  "affiliate",
  "investor",
  "sitemap",
  "feed",
  "rss",
];

/**
 * Scores a single URL based on keyword relevance.
 * Positive = relevant, -1 = blacklisted.
 */
const scoreLink = (href) => {
  const lower = href.toLowerCase();

  // Immediately discard blacklisted paths
  if (BLACKLIST_KEYWORDS.some((kw) => lower.includes(kw))) return -1;

  // Skip non-page resources
  if (/\.(pdf|zip|png|jpg|jpeg|gif|svg|css|js|xml|json)(\?|$)/i.test(lower)) {
    return -1;
  }

  let score = 0;
  for (const kw of HIGH_VALUE_KEYWORDS) {
    if (lower.includes(kw)) score += 1;
  }

  // Prefer shorter, cleaner paths (top-level pages)
  try {
    const pathDepth = (new URL(href).pathname.match(/\//g) || []).length;
    if (pathDepth === 1) score += 2; // e.g. /about
    if (pathDepth === 2) score += 1; // e.g. /company/about
  } catch {
    // If URL parsing fails, keep score as-is
  }

  return score;
};

/**
 * Given a Puppeteer page loaded at the homepage,
 * extract and rank all internal links, returning
 * the top N most relevant ones to visit.
 *
 * IMPORTANT: Link resolution happens in Node context,
 * not inside page.evaluate() — page.evaluate() can only
 * access browser globals, not Node functions.
 */
export const getRelevantLinks = async (page, baseUrl, maxLinks = 4) => {
  const origin = new URL(baseUrl).origin;

  // Step 1: Extract raw href strings from the browser context
  const rawHrefs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("a[href]"))
      .map((a) => a.getAttribute("href"))
      .filter(Boolean);
  });

  // Step 2: Resolve and score in Node context
  const scored = rawHrefs
    .map((href) => {
      const resolved = normalizeUrl(origin, href);
      if (!resolved) return null;

      // Only follow internal links
      if (!resolved.startsWith(origin)) return null;

      return { url: resolved, score: scoreLink(resolved) };
    })
    .filter(Boolean)
    .filter((link) => link.score >= 0) // drop blacklisted
    .sort((a, b) => b.score - a.score); // highest score first

  // Step 3: Deduplicate by URL
  const seen = new Set();
  // Also skip the homepage itself
  seen.add(normalizeUrl(origin, baseUrl));
  const unique = [];

  for (const link of scored) {
    if (!seen.has(link.url)) {
      seen.add(link.url);
      unique.push(link);
    }
    if (unique.length >= maxLinks) break;
  }

  console.log(
    `🔗 Selected ${unique.length} sub-pages to crawl:`,
    unique.map((l) => l.url)
  );
  return unique.map((l) => l.url);
};
