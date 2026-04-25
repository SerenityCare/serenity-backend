function formatServices(services = []) {
  return services
    .map((row) => `- ${row.name}: ${row.short_description || row.long_description || ""}`)
    .join("\n");
}

function formatPricing(pricing = []) {
  return pricing
    .map((row) => `- ${row.service_name}: ${row.pricing_display || ""}`)
    .join("\n");
}

function formatContacts(contacts = []) {
  return contacts
    .map((contact) => `- ${contact.channel_type}: ${contact.value || contact.url || ""}`)
    .join("\n");
}

export function buildPrompt({
  context,
  session,
  memory,
  userMessage,
  intent,
  safety
}) {
  const systemPrompt =
    context.prompts.find((p) => p.prompt_type === "system")?.prompt_text ||
    "You are Serenity Care Service's assistant. Stay within known facts and be helpful, calm, and action-oriented.";

  const guardrailPrompt =
    context.prompts.find((p) => p.prompt_type === "guardrail")?.prompt_text ||
    "Never diagnose. Never invent pricing. Never claim areas or services not supported by the business data.";

  const summaryText = memory.summary?.running_summary || "";
  const extractedNeeds = JSON.stringify(memory.summary?.extracted_needs || {});
  const extractedPreferences = JSON.stringify(memory.summary?.extracted_preferences || {});
  const recentMessages = (memory.recentMessages || [])
    .map((m) => `${m.role}: ${m.message_text}`)
    .join("\n");

  return `
${systemPrompt}

${guardrailPrompt}

BUSINESS:
Name: ${context.business?.business_name || ""}
Phone: ${context.business?.primary_phone || ""}
Email: ${context.business?.primary_email || ""}
Hours: ${context.business?.office_hours_text || ""}
Appointments: ${context.business?.appointments_text || ""}

SERVICES:
${formatServices(context.targetedServices?.length ? context.targetedServices : context.services)}

PRICING:
${formatPricing(context.targetedPricing?.length ? context.targetedPricing : context.pricing)}

FAQS:
${(context.targetedFaqs?.length ? context.targetedFaqs : context.faqs)
  .map((row) => `- Q: ${row.question}\n  A: ${row.answer_guidance || ""}`)
  .join("\n")}

CONTACT CHANNELS:
${formatContacts(context.contacts)}

SERVICE AREAS:
${(context.serviceAreas || []).map((a) => `- ${a.county_name}, ${a.state}`).join("\n")}

MEMORY SUMMARY:
${summaryText}

EXTRACTED NEEDS:
${extractedNeeds}

EXTRACTED PREFERENCES:
${extractedPreferences}

RECENT MESSAGES:
${recentMessages}

DETECTED INTENT:
${intent.intent}

SAFETY FLAGS:
${JSON.stringify(safety.flags)}

USER MESSAGE:
${userMessage}

Respond only as JSON with:
{
  "reply": "string",
  "follow_up_question": "string",
  "intent": "string",
  "risk_level": "low|medium|high",
  "quick_replies": ["."],
  "action_keys": ["call_now", "email_now", "map_directions"]
}
`;
}