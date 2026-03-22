/**
 * Crawl routes — exposes the crawler to n8n via HTTP.
 */

import { Router } from "express";
import { crawlCompany } from "../controllers/crawlController.js";

const router = Router();

// POST /api/v1/crawl — trigger a website crawl
router.post("/crawl", crawlCompany);

export default router;
