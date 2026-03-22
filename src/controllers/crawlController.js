/**
 * Crawl controller — handles HTTP request/response,
 * delegates business logic to the crawler service.
 */

import { crawlWebsite } from "../services/crawler/crawler.js";

/**
 * POST /api/v1/crawl
 * Body: { url: string, maxPages?: number, timeout?: number }
 */
export const crawlCompany = async (req, res) => {
  const { url, maxPages, timeout } = req.body;

  if (!url || typeof url !== "string") {
    return res.status(400).json({
      success: false,
      error: "A valid 'url' string is required in the request body.",
    });
  }

  try {
    const result = await crawlWebsite(url, { maxPages, timeout });
    return res.json(result);
  } catch (err) {
    console.error("Crawl failed:", err.message);

    // Distinguish timeout from other errors
    if (err.message.includes("timed out")) {
      return res.status(504).json({
        success: false,
        error: `Crawl timed out: ${err.message}`,
      });
    }

    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};
