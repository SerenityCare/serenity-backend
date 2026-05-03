import {
  selectRows,
  insertRows,
  updateRows,
  deleteRows
} from "../config/db.js";

function sortByText(a, b, key) {
  return String(a?.[key] || "").localeCompare(String(b?.[key] || ""));
}

function ilike(value, keyword) {
  return String(value || "")
    .toLowerCase()
    .includes(String(keyword || "").toLowerCase());
}

export async function getBusinessProfile() {
  return await selectRows({
    table: "business_profile",
    columns: "*",
    filters: { website_status: "active" },
    limit: 1,
    maybeSingle: true
  });
}

export async function getContactChannels() {
  const rows = await selectRows({
    table: "contact_channels",
    columns: "*",
    filters: {
      is_active: true,
      is_public: true
    }
  });

  return rows.sort((a, b) => {
    if (Boolean(b.is_primary) !== Boolean(a.is_primary)) {
      return Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary));
    }
    return Number(a.sort_order || 0) - Number(b.sort_order || 0);
  });
}

export async function getPrimaryLocation() {
  const rows = await selectRows({
    table: "locations",
    columns: "*",
    filters: { is_active: true }
  });

  const sorted = rows.sort((a, b) => {
    if (Boolean(b.is_primary) !== Boolean(a.is_primary)) {
      return Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary));
    }
    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });

  return sorted[0] || null;
}

export async function getServiceAreas() {
  const rows = await selectRows({
    table: "service_areas",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => sortByText(a, b, "county_name"));
}

export async function getAssistantActions() {
  const rows = await selectRows({
    table: "assistant_actions",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });
}

export async function getAssistantPrompts() {
  const rows = await selectRows({
    table: "assistant_prompts",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const typeDiff = sortByText(a, b, "prompt_type");
    if (typeDiff !== 0) return typeDiff;
    return Number(b.version || 0) - Number(a.version || 0);
  });
}

export async function getAssistantRules() {
  const rows = await selectRows({
    table: "assistant_rules",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const priorityDiff = Number(b.priority || 0) - Number(a.priority || 0);
    if (priorityDiff !== 0) return priorityDiff;
    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });
}

export async function getEscalationRules() {
  const rows = await selectRows({
    table: "escalation_rules",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const sevDiff = sortByText(b, a, "severity");
    if (sevDiff !== 0) return sevDiff;
    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });
}

export async function getServices() {
  const rows = await selectRows({
    table: "services",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (orderDiff !== 0) return orderDiff;
    return sortByText(a, b, "name");
  });
}

export async function getServiceBySlug(slug) {
  return await selectRows({
    table: "services",
    columns: "*",
    filters: {
      slug,
      is_active: true
    },
    limit: 1,
    maybeSingle: true
  });
}

export async function getServicesByCategory(category) {
  const rows = await selectRows({
    table: "services",
    columns: "*",
    filters: {
      is_active: true,
      category
    }
  });

  return rows.sort((a, b) => {
    const orderDiff = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (orderDiff !== 0) return orderDiff;
    return sortByText(a, b, "name");
  });
}

export async function searchServicesByKeyword(keyword) {
  const rows = await getServices();

  return rows.filter((row) =>
    ilike(row.name, keyword) ||
    ilike(row.short_description, keyword) ||
    ilike(row.long_description, keyword) ||
    ilike(row.best_for, keyword) ||
    ilike(row.what_is_included, keyword)
  );
}

/* =========================
   PRICING
   Schema-backed: service_pricing joined with services
========================= */

export async function getPricing() {
  const pricingRows = await selectRows({
    table: "service_pricing",
    columns: "*, services!service_pricing_service_id_fkey(id, slug, name, sort_order, is_active)",
    filters: { is_active: true }
  });

  return (pricingRows || [])
    .filter((row) => row.services && row.services.is_active === true)
    .map((row) => ({
      ...row,
      service_name: row.services?.name || "",
      service_slug: row.services?.slug || ""
    }))
    .sort((a, b) => {
      const aOrder = Number(a.services?.sort_order || 0);
      const bOrder = Number(b.services?.sort_order || 0);
      if (aOrder !== bOrder) return aOrder - bOrder;
      return sortByText(a, b, "service_name");
    });
}

export async function getPricingByServiceSlug(slug) {
  const pricingRows = await selectRows({
    table: "service_pricing",
    columns: "*, services!service_pricing_service_id_fkey(id, slug, name, sort_order, is_active)",
    filters: { is_active: true }
  });

  return (pricingRows || [])
    .filter((row) => row.services && row.services.is_active === true && row.services.slug === slug)
    .map((row) => ({
      ...row,
      service_name: row.services?.name || "",
      service_slug: row.services?.slug || ""
    }))
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
}

export async function searchPricingByServiceName(keyword) {
  const pricingRows = await getPricing();

  return pricingRows.filter((row) =>
    ilike(row.service_name, keyword) ||
    ilike(row.pricing_display, keyword) ||
    ilike(row.disclaimer_text, keyword) ||
    ilike(row.pricing_label, keyword)
  );
}

/* =========================
   FAQS
========================= */

export async function getFaqs() {
  const rows = await selectRows({
    table: "faqs",
    columns: "*",
    filters: { is_active: true }
  });

  return rows.sort((a, b) => {
    const priorityDiff = Number(b.priority || 0) - Number(a.priority || 0);
    if (priorityDiff !== 0) return priorityDiff;
    return Number(a.sort_order || 0) - Number(b.sort_order || 0);
  });
}

export async function getFaqsByTopic(topic) {
  const rows = await selectRows({
    table: "faqs",
    columns: "*",
    filters: {
      is_active: true,
      topic
    }
  });

  return rows.sort((a, b) => {
    const priorityDiff = Number(b.priority || 0) - Number(a.priority || 0);
    if (priorityDiff !== 0) return priorityDiff;
    return Number(a.sort_order || 0) - Number(b.sort_order || 0);
  });
}

export async function searchFaqsByKeyword(keyword) {
  const rows = await getFaqs();

  return rows.filter((row) =>
    ilike(row.question, keyword) ||
    ilike(row.answer_guidance, keyword) ||
    ilike(row.topic, keyword)
  );
}

/* =========================
   CONVERSATION / MEMORY
========================= */

export async function updateSessionContact(sessionId, patch = {}) {
  const updates = {};

  if (patch.userName) updates.user_name = patch.userName;
  if (patch.userPhone) updates.user_phone = patch.userPhone;
  if (patch.userEmail) updates.user_email = patch.userEmail;

  if (!Object.keys(updates).length) return null;

  updates.updated_at = new Date().toISOString();

  const rows = await updateRows(
    "conversation_sessions",
    updates,
    { id: sessionId }
  );

  return rows[0] || null;
}

export async function getSessionByToken(sessionToken) {
  return await selectRows({
    table: "conversation_sessions",
    columns: "*",
    filters: { session_token: sessionToken },
    limit: 1,
    maybeSingle: true
  });
}

export async function createSession({
  sessionToken,
  userName = null,
  userPhone = null,
  userEmail = null,
  locationGuess = null,
  lastIntent = null
}) {
  const rows = await insertRows("conversation_sessions", {
    session_token: sessionToken,
    user_name: userName,
    user_phone: userPhone,
    user_email: userEmail,
    channel: "website",
    status: "active",
    location_guess: locationGuess,
    last_intent: lastIntent,
    risk_level: "low"
  });

  return rows[0] || null;
}

export async function getOrCreateSession(sessionToken) {
  const existing = await getSessionByToken(sessionToken);
  if (existing) return existing;
  return await createSession({ sessionToken });
}

export async function touchSession(sessionId, lastIntent = null, riskLevel = null) {
  const rows = await updateRows(
    "conversation_sessions",
    {
      last_message_at: new Date().toISOString(),
      last_intent: lastIntent,
      risk_level: riskLevel,
      updated_at: new Date().toISOString()
    },
    { id: sessionId }
  );

  return rows[0] || null;
}

export async function insertConversationMessage({
  sessionId,
  role,
  messageText,
  messageJson = {},
  intentDetected = null,
  confidenceScore = null,
  riskFlags = []
}) {
  const rows = await insertRows("conversation_messages", {
    session_id: sessionId,
    role,
    message_text: messageText,
    message_json: messageJson,
    intent_detected: intentDetected,
    confidence_score: confidenceScore,
    risk_flags: riskFlags
  });

  return rows[0] || null;
}

export async function getRecentMessages(sessionId, limit = 12) {
  const rows = await selectRows({
    table: "conversation_messages",
    columns: "*",
    filters: { session_id: sessionId },
    orderBy: "created_at",
    ascending: false,
    limit
  });

  return [...rows].reverse();
}

export async function getConversationSummary(sessionId) {
  return await selectRows({
    table: "conversation_summaries",
    columns: "*",
    filters: { session_id: sessionId },
    limit: 1,
    maybeSingle: true
  });
}

export async function upsertConversationSummary({
  sessionId,
  runningSummary,
  extractedNeeds = {},
  extractedPreferences = {}
}) {
  const existing = await getConversationSummary(sessionId);

  if (existing?.id) {
    const rows = await updateRows(
      "conversation_summaries",
      {
        running_summary: runningSummary,
        extracted_needs: extractedNeeds,
        extracted_preferences: extractedPreferences,
        updated_at: new Date().toISOString()
      },
      { session_id: sessionId }
    );

    return rows[0] || null;
  }

  const rows = await insertRows("conversation_summaries", {
    session_id: sessionId,
    running_summary: runningSummary,
    extracted_needs: extractedNeeds,
    extracted_preferences: extractedPreferences,
    updated_at: new Date().toISOString()
  });

  return rows[0] || null;
}

export async function createRiskEvent({
  slug,
  sessionId = null,
  messageId = null,
  ruleId = null,
  severity,
  detectedText = null,
  actionTaken = null
}) {
  const rows = await insertRows("risk_events", {
    slug,
    session_id: sessionId,
    message_id: messageId,
    rule_id: ruleId,
    severity,
    detected_text: detectedText,
    action_taken: actionTaken
  });

  return rows[0] || null;
}

export async function clearConversationMessages(sessionId) {
  return await deleteRows("conversation_messages", { session_id: sessionId });
}

export async function clearConversationSummaries(sessionId) {
  return await deleteRows("conversation_summaries", { session_id: sessionId });
}