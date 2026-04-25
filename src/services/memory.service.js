import {
  getRecentMessages,
  getSummary,
  upsertSummary
} from "../repositories/conversation.repo.js";

function extractFactsFromMessages(messages = []) {
  const extractedNeeds = {};
  const extractedPreferences = {};

  const combined = messages.map((m) => m.message_text || "").join(" ").toLowerCase();

  if (combined.includes("mother") || combined.includes("mom")) {
    extractedNeeds.care_for = "mother";
  } else if (combined.includes("father") || combined.includes("dad")) {
    extractedNeeds.care_for = "father";
  } else if (combined.includes("myself") || combined.includes("for me")) {
    extractedNeeds.care_for = "self";
  }

  if (combined.includes("overnight")) {
    extractedPreferences.schedule = "overnight";
  } else if (combined.includes("daytime")) {
    extractedPreferences.schedule = "daytime";
  } else if (combined.includes("24-hour") || combined.includes("24 hour")) {
    extractedPreferences.schedule = "24-hour";
  }

  if (combined.includes("price") || combined.includes("cost")) {
    extractedPreferences.price_sensitive = true;
  }

  if (combined.includes("pierce")) {
    extractedPreferences.county = "Pierce County";
  } else if (combined.includes("king")) {
    extractedPreferences.county = "King County";
  }

  return { extractedNeeds, extractedPreferences };
}

function buildRunningSummary(messages = [], previousSummary = "") {
  const recent = messages
    .slice(-8)
    .map((m) => `${m.role}: ${m.message_text}`)
    .join(" | ");

  if (!previousSummary) {
    return recent.slice(0, 2000);
  }

  const merged = `${previousSummary} | ${recent}`;
  return merged.slice(-2500);
}

export async function getConversationMemory(sessionId) {
  const [summary, recentMessages] = await Promise.all([
    getSummary(sessionId),
    getRecentMessages(sessionId, 12)
  ]);

  return {
    summary,
    recentMessages
  };
}

export async function refreshConversationSummary(sessionId) {
  const [existingSummary, messages] = await Promise.all([
    getSummary(sessionId),
    getRecentMessages(sessionId, 20)
  ]);

  const facts = extractFactsFromMessages(messages);
  const runningSummary = buildRunningSummary(
    messages,
    existingSummary?.running_summary || ""
  );

  const saved = await upsertSummary({
    sessionId,
    runningSummary,
    extractedNeeds: facts.extractedNeeds,
    extractedPreferences: facts.extractedPreferences
  });

  return saved;
}