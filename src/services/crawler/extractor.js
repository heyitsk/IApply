/**
 * Page content extractor — pulls structured text
 * from a Puppeteer page without destructively modifying the DOM.
 */

import { cleanText } from "./utils.js";

/**
 * Selectors for elements that typically contain noise
 * (navigation, footers, popups, etc.) — used in :not() filtering.
 */
const NOISE_SELECTORS = [
  "nav",
  "footer",
  "header",
  "script",
  "style",
  "noscript",
  "iframe",
  "svg",
  '[class*="cookie"]',
  '[class*="banner"]',
  '[class*="popup"]',
  '[class*="modal"]',
  '[id*="cookie"]',
  '[id*="chat"]',
  '[role="navigation"]',
  '[role="banner"]',
];

/**
 * Core extraction function — pulls structured content
 * from the currently loaded page.
 *
 * Uses non-destructive extraction: instead of removing DOM
 * elements, we check each element's ancestry to skip noise.
 */
export const extractPageContent = async (page, url) => {
  try {
    // Wait for page to settle
    await page
      .waitForNetworkIdle({ idleTime: 1500, timeout: 15000 })
      .catch(() => console.warn(`⚠️  Network didn't fully idle on ${url}`));

    // Additional wait for SPAs that render after network idle
    await page
      .waitForFunction(
        () => {
          const body = document.body?.innerText || "";
          return body.trim().length > 100;
        },
        { timeout: 8000 }
      )
      .catch(() =>
        console.warn("⚠️  Page may not have fully rendered — extracting anyway")
      );

    const noiseSelectorsStr = NOISE_SELECTORS.join(", ");

    const content = await page.evaluate((noiseSelectors) => {
      /**
       * Checks whether an element is inside a noise container
       * without removing anything from the DOM.
       */
      const isInsideNoise = (el) => {
        let current = el;
        while (current && current !== document.body) {
          if (current.matches && current.matches(noiseSelectors)) {
            return true;
          }
          current = current.parentElement;
        }
        return false;
      };

      // ── Extract headings (H1–H3) ──
      const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
        .filter((h) => !isInsideNoise(h))
        .map((h) => h.innerText?.trim())
        .filter((t) => t && t.length > 3 && t.length < 200)
        .slice(0, 15);

      // ── Extract meaningful paragraphs ──
      const paragraphs = Array.from(
        document.querySelectorAll("p, li, blockquote, [class*='description']")
      )
        .filter((el) => !isInsideNoise(el))
        .map((el) => el.innerText?.trim())
        .filter((t) => t && t.length > 30 && t.length < 1500)
        .slice(0, 30);

      // ── Extract meta tags ──
      const metaDescription =
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute("content") || "";
      const ogDescription =
        document
          .querySelector('meta[property="og:description"]')
          ?.getAttribute("content") || "";

      // ── Page title ──
      const title = document.title || "";

      // ── JSON-LD structured data (if available) ──
      let jsonLd = null;
      try {
        const ldScript = document.querySelector(
          'script[type="application/ld+json"]'
        );
        if (ldScript) {
          const parsed = JSON.parse(ldScript.textContent);
          // Extract organization info if present
          const org = Array.isArray(parsed)
            ? parsed.find((item) => item["@type"] === "Organization")
            : parsed["@type"] === "Organization"
              ? parsed
              : null;
          if (org) {
            jsonLd = {
              name: org.name || null,
              description: org.description || null,
              url: org.url || null,
            };
          }
        }
      } catch {
        // JSON-LD parsing failed — not critical
      }

      return {
        title,
        metaDescription,
        ogDescription,
        headings,
        paragraphs,
        jsonLd,
      };
    }, noiseSelectorsStr);

    return {
      url,
      title: cleanText(content.title),
      metaDescription: cleanText(
        content.metaDescription || content.ogDescription
      ),
      headings: content.headings.map(cleanText).filter(Boolean),
      paragraphs: content.paragraphs.map(cleanText).filter(Boolean),
      jsonLd: content.jsonLd,
    };
  } catch (err) {
    console.error(`❌ Extraction failed for ${url}:`, err.message);
    return {
      url,
      title: "",
      metaDescription: "",
      headings: [],
      paragraphs: [],
      jsonLd: null,
    };
  }
};
