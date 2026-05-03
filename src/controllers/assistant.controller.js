import { handleAssistantMessage } from "../services/assistant.service.js";
import { getAssistantContext } from "../services/retrieval.service.js";
import {
  clearConversationMessages,
  clearConversationSummaries,
  getRecentMessages,
  getSessionByToken,
  touchSession
} from "../repositories/assistant.repo.js";
import { env } from "../config/env.js";

function makeSessionToken() {
  return `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function getConfig(req, res) {
  try {
    const context = await getAssistantContext();

    res.json({
      business_name: context?.business?.business_name || "Serenity Care Service",
      welcome_message:
        "Hi — I can help you explore services, pricing, directions, and contact options.",
      starter_chips: [
        "Explore services",
        "Ask about pricing",
        "Talk to someone",
        "Get directions"
      ],
      phone: context?.business?.primary_phone || null,
      email: context?.business?.primary_email || null,
      address: context?.primaryLocation
        ? [
            context.primaryLocation.address_line_1,
            context.primaryLocation.address_line_2,
            context.primaryLocation.city,
            context.primaryLocation.state,
            context.primaryLocation.postal_code
          ]
            .filter(Boolean)
            .join(", ")
        : null,
      map_url: context?.primaryLocation?.google_maps_url || null
    });
  } catch (error) {
    console.error("[CONFIG ERROR]", error.message);

    res.status(500).json({
      error: "Failed to load assistant config",
      detail: env.nodeEnv === "development" ? error.message : undefined
    });
  }
}

export async function chat(req, res) {
  try {
    const sessionToken = req.body?.session_token || makeSessionToken();
    const userMessage = String(req.body?.user_message || "").trim();

    if (!userMessage) {
      return res.status(400).json({ error: "Missing user_message" });
    }

const userName = String(req.body?.user_name || req.body?.userName || "").trim();
const userEmail = String(req.body?.user_email || req.body?.userEmail || "").trim();
const userPhone = String(req.body?.user_phone || req.body?.userPhone || "").trim();

const payload = await handleAssistantMessage({
  sessionToken,
  userMessage,
  userName,
  userEmail,
  userPhone
});

    res.json(payload);
  } catch (error) {
    console.error("[CHAT ERROR]", error.message);

    res.status(500).json({
      error: "Assistant failed",
      detail: env.nodeEnv === "development" ? error.message : undefined
    });
  }
}

export async function getHistory(req, res) {
  try {
    const sessionToken = String(req.query?.session_token || "").trim();

    if (!sessionToken) {
      return res.json({
        session_token: null,
        messages: []
      });
    }

    const session = await getSessionByToken(sessionToken);

    if (!session || !session.id) {
      return res.json({
        session_token: sessionToken,
        messages: []
      });
    }

    const messages = await getRecentMessages(session.id, 50);

    res.json({
      session_token: sessionToken,
      session_id: session.id,
      messages: messages || []
    });
  } catch (error) {
    console.error("[HISTORY ERROR]", error.message);

    res.status(500).json({
      error: "Failed to load assistant history",
      detail: env.nodeEnv === "development" ? error.message : undefined
    });
  }
}

export async function resetConversation(req, res) {
  try {
    const sessionToken = String(req.body?.session_token || "").trim();

    if (!sessionToken) {
      return res.status(400).json({ error: "Missing session_token" });
    }

    const session = await getSessionByToken(sessionToken);

    if (!session || !session.id) {
      return res.json({
        success: true,
        session_token: sessionToken,
        cleared: false
      });
    }

    await clearConversationMessages(session.id);
    await clearConversationSummaries(session.id);
    await touchSession(session.id, null, "low");

    res.json({
      success: true,
      session_token: sessionToken,
      cleared: true
    });
  } catch (error) {
    console.error("[RESET ERROR]", error.message);

    res.status(500).json({
      error: "Failed to reset assistant conversation",
      detail: env.nodeEnv === "development" ? error.message : undefined
    });
  }
}