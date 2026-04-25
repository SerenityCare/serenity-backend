import express from "express";

import {
  chat,
  getConfig,
  getHistory,
  resetConversation
} from "../controllers/assistant.controller.js";

import {
  getAssistantContext,
  getFaqData,
  getPricingData,
  getServicesData
} from "../services/retrieval.service.js";

const router = express.Router();

router.post("/chat", chat);
router.get("/config", getConfig);
router.get("/history", getHistory);
router.post("/reset", resetConversation);

router.get("/context", async (req, res) => {
  try {
    const context = await getAssistantContext();
    res.json(context);
  } catch (error) {
    console.error("[CONTEXT ERROR]", error.message);
    res.status(500).json({ error: "Failed to load assistant context" });
  }
});

router.get("/services", async (req, res) => {
  try {
    const data = await getServicesData({
      slug: req.query.slug || null,
      category: req.query.category || null,
      keyword: req.query.q || null
    });

    res.json(data);
  } catch (error) {
    console.error("[SERVICES ERROR]", error.message);
    res.status(500).json({ error: "Failed to load services" });
  }
});

router.get("/pricing", async (req, res) => {
  try {
    const data = await getPricingData({
      serviceSlug: req.query.slug || null,
      serviceNameKeyword: req.query.q || null
    });

    res.json(data);
  } catch (error) {
    console.error("[PRICING ERROR]", error.message);
    res.status(500).json({ error: "Failed to load pricing" });
  }
});

router.get("/faqs", async (req, res) => {
  try {
    const data = await getFaqData({
      topic: req.query.topic || null,
      keyword: req.query.q || null
    });

    res.json(data);
  } catch (error) {
    console.error("[FAQS ERROR]", error.message);
    res.status(500).json({ error: "Failed to load FAQs" });
  }
});

export default router;