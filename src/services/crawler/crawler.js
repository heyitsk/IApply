/**
 * Main crawler orchestrator — ties together page routing,
 * extraction, and aggregation into a single crawlWebsite() call.
 *
 * Features:
 * - Global timeout to prevent infinite crawls
 * - Simple concurrency limiter (max 2 simultaneous crawls)
 * - Fresh page per sub-URL to avoid listener stacking
 * - Request interception to block unnecessary assets
 */

import puppeteer from "puppeteer";
import { getRelevantLinks } from "./pageRouter.js";
import { extractPageContent } from "./extractor.js";
import { aggregateContent } from "./aggregator.js";
import { withRetry, isValidUrl } from "./utils.js";

// ── Simple concurrency limiter ──
// Puppeteer is memory-heavy; limit concurrent crawls
const MAX_CONCURRENT = 2;
let activeCrawls = 0;
const queue = [];

const acquireSlot = () =>
  new Promise((resolve) => {
    if (activeCrawls < MAX_CONCURRENT) {
      activeCrawls++;
      resolve();
    } else {
      queue.push(resolve);
    }
  });

const releaseSlot = () => {
  activeCrawls--;
  if (queue.length > 0) {
    activeCrawls++;
    const next = queue.shift();
    next();
  }
};

/**
 * Configures a Puppeteer page with user agent, viewport,
 * and request interception to block heavy assets.
 */
const configurePage = async (page) => {
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
      "AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/120.0.0.0 Safari/537.36"
  );

  await page.setViewport({ width: 1280, height: 800 });

  // Block images, fonts, stylesheets, media — we only need text
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const type = req.resourceType();
    if (["image", "stylesheet", "font", "media"].includes(type)) {
      req.abort();
    } else {
      req.continue();
    }
  });
};

/**
 * Main entry point. Crawls a website and returns structured data.
 *
 * @param {string} url - The homepage URL to crawl
 * @param {object} options
 * @param {number} options.maxPages - Max sub-pages to crawl (default: 4)
 * @param {number} options.timeout - Global timeout in ms (default: 60000)
 * @returns {Promise<object>} Structured company data
 */
export const crawlWebsite = async (url, options = {}) => {
  const { maxPages = 4, timeout = 60000 } = options;

  // ── Validate input ──
  if (!isValidUrl(url)) {
    throw new Error(`Invalid URL provided: ${url}`);
  }

  // ── Wait for a concurrency slot ──
  await acquireSlot();

  console.log(`🚀 Starting crawl for: ${url}`);

  // ── Global timeout wrapper ──
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  let browser;

  try {
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--window-size=1280,800",
      ],
    });

    const pagesData = [];

    // Helper: throw if global timeout has fired
    const checkAborted = () => {
      if (controller.signal.aborted) {
        throw new Error(`Crawl timed out after ${timeout}ms`);
      }
    };

    // ── Step 1: Load and extract the homepage ──
    console.log(`📄 Loading homepage...`);
    const homePage = await browser.newPage();
    await configurePage(homePage);

    await withRetry(() =>
      homePage.goto(url, { waitUntil: "networkidle2", timeout: 30000 })
    );
    checkAborted();

    const homepageData = await extractPageContent(homePage, url);
    pagesData.push(homepageData);
    console.log(`✅ Homepage extracted`);

    // ── Step 2: Find relevant sub-pages ──
    const subPageUrls = await getRelevantLinks(homePage, url, maxPages);
    await homePage.close();
    checkAborted();

    // ── Step 3: Crawl each sub-page ──
    for (const subUrl of subPageUrls) {
      checkAborted();

      try {
        console.log(`📄 Crawling: ${subUrl}`);
        const subPage = await browser.newPage();
        await configurePage(subPage);

        await withRetry(() =>
          subPage.goto(subUrl, {
            waitUntil: "networkidle2",
            timeout: 25000,
          })
        );

        const subPageData = await extractPageContent(subPage, subUrl);
        pagesData.push(subPageData);
        await subPage.close();

        console.log(`✅ Extracted: ${subUrl}`);

        // Polite delay between pages — avoids rate limiting
        await new Promise((res) => setTimeout(res, 1200));
      } catch (err) {
        console.warn(`⚠️  Skipping ${subUrl}: ${err.message}`);
      }
    }

    // ── Step 4: Aggregate all pages into structured output ──
    const aggregated = aggregateContent(pagesData);

    console.log(`🎉 Crawl complete. Pages crawled: ${pagesData.length}`);

    return {
      success: true,
      url,
      pagesCrawled: pagesData.length,
      data: aggregated,
    };
  } finally {
    clearTimeout(timeoutId);
    if (browser) await browser.close();
    releaseSlot();
  }
};
