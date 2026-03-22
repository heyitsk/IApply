/**
 * Content aggregator — merges data from all crawled pages
 * into a clean, structured JSON object for n8n consumption.
 */

import { cleanText } from "./utils.js";

/**
 * Takes raw extracted data from multiple pages and produces
 * a structured JSON summary of the company.
 *
 * Output shape:
 * {
 *   companyName: string,
 *   description: string,
 *   products: string[],
 *   keyFacts: string[],
 *   pages: { url, title, metaDescription }[]
 * }
 */
export const aggregateContent = (pagesData) => {
  const seen = new Set();
  const allHeadings = [];
  const allParagraphs = [];
  const pages = [];

  // -- Derive company name --
  // Priority: JSON-LD > homepage title > first page title
  let companyName = "";
  for (const page of pagesData) {
    if (page.jsonLd?.name) {
      companyName = page.jsonLd.name;
      break;
    }
  }
  if (!companyName && pagesData[0]?.title) {
    // Strip common suffixes like "| Home", "- Official Site"
    companyName = pagesData[0].title
      .split(/[\|\-–—]/)[0]
      .trim();
  }

  // -- Derive description --
  // Priority: JSON-LD description > homepage meta > first non-empty meta
  let description = "";
  for (const page of pagesData) {
    if (page.jsonLd?.description) {
      description = page.jsonLd.description;
      break;
    }
  }
  if (!description) {
    for (const page of pagesData) {
      if (page.metaDescription && page.metaDescription.length > 20) {
        description = page.metaDescription;
        break;
      }
    }
  }

  // -- Collect and deduplicate all content --
  for (const page of pagesData) {
    pages.push({
      url: page.url,
      title: page.title,
      metaDescription: page.metaDescription,
    });

    for (const heading of page.headings) {
      const clean = cleanText(heading);
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        allHeadings.push(clean);
      }
    }

    for (const para of page.paragraphs) {
      const clean = cleanText(para);
      if (clean && clean.length > 30 && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        allParagraphs.push(clean);
      }
    }
  }

  // -- Extract product/service mentions from headings --
  const productKeywords = [
    "product", "solution", "service", "platform",
    "feature", "tool", "offering",
  ];
  const products = allHeadings.filter((h) =>
    productKeywords.some((kw) => h.toLowerCase().includes(kw))
  );

  // -- Build key facts from the most informative paragraphs --
  // Prefer shorter, punchy statements (likely taglines or summaries)
  const keyFacts = allParagraphs
    .filter((p) => p.length > 30 && p.length < 300)
    .slice(0, 10);

  // -- Build raw summary for downstream LLM use (word-capped) --
  let rawParts = [];
  for (const page of pagesData) {
    rawParts.push(`--- Page: ${page.url} ---`);
    if (page.metaDescription) rawParts.push(`Meta: ${page.metaDescription}`);
    for (const h of page.headings) rawParts.push(`Heading: ${h}`);
    for (const p of page.paragraphs) rawParts.push(p);
  }

  let rawSummary = rawParts.join("\n");
  const words = rawSummary.split(" ");
  if (words.length > 3000) {
    console.warn("⚠️  Summary truncated to 3000 words for token limits");
    rawSummary = words.slice(0, 3000).join(" ") + "... [truncated]";
  }

  return {
    companyName,
    description,
    products,
    keyFacts,
    rawSummary: rawSummary.trim(),
    pages,
  };
};
