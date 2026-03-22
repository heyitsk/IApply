/**
 * Crawler utility functions — text cleaning, URL handling, retry logic.
 */

/**
 * Cleans raw text — strips excessive whitespace and blank lines.
 * Keeps unicode characters (for international company names).
 */
export const cleanText = (text) => {
  if (!text) return "";
  return text
    .replace(/[\t\r]+/g, " ")
    .replace(/ {2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

/**
 * Retries an async function up to `retries` times
 * with exponential backoff delay.
 */
export const withRetry = async (fn, retries = 3, delay = 1000) => {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === retries - 1) throw err;
      console.warn(`Retry ${i + 1}/${retries} after error: ${err.message}`);
      await new Promise((res) => setTimeout(res, delay * (i + 1)));
    }
  }
};

/**
 * Checks if a URL is valid and uses http(s).
 */
export const isValidUrl = (url) => {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
};

/**
 * Resolves a relative href against a base URL,
 * normalizes trailing slashes, and strips query/hash
 * for clean deduplication.
 */
export const normalizeUrl = (base, href) => {
  try {
    const resolved = new URL(href, base);
    // Strip query params, hash, and trailing slash
    let clean = resolved.origin + resolved.pathname;
    if (clean.length > 1 && clean.endsWith("/")) {
      clean = clean.slice(0, -1);
    }
    return clean;
  } catch {
    return null;
  }
};
