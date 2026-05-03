import OpenAI from "openai";
import {
  getAssistantContext,
  getFaqData,
  getPricingData,
  getServicesData
} from "./retrieval.service.js";
import {
  detectIntent,
  detectSafetyFlags,
  normalizeAssistantJson,
  slugifyLite
} from "./nlp.service.js";
import { buildPrompt } from "./prompt.service.js";
import { buildActions } from "./action.service.js";
import {
  createRiskEvent,
  getConversationSummary,
  getOrCreateSession,
  getRecentMessages,
  insertConversationMessage,
  touchSession,
  updateSessionContact,
  upsertConversationSummary
} from "../repositories/assistant.repo.js";
import { env } from "../config/env.js";

const openai = env.openAiApiKey
  ? new OpenAI({ apiKey: env.openAiApiKey })
  : null;

function normalizeText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value) {
  return String(value || "")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function extractContactDetails(text = "") {
  const input = String(text || "");

  const emailMatch = input.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = input.match(/(\+?\d[\d\s\-().]{6,}\d)/);

  return {
    email: emailMatch ? emailMatch[0].trim() : "",
    phone: phoneMatch ? phoneMatch[0].replace(/[^\d+]/g, "").trim() : ""
  };
}

function buildLeadCaptureReply(missing = []) {
  const missingText = missing.join(" and ");

  return buildReplyPayload({
    reply:
      `Before we continue, please share your ${missingText}. This helps Serenity follow up correctly.`,
    followUpQuestion:
      `Please send your ${missingText} so we can continue.`,
    intent: "lead_capture",
    riskLevel: "low",
    quickReplies: [],
    actionKeys: []
  });
}

function buildLeadCaptureActions(missing = []) {
  return [
    {
      action_key: "lead_capture_form",
      label: "Continue",
      action_type: "lead_capture_form",
      fields: missing.map((field) => ({
        name: field === "email address" ? "email" : "phone",
        label: field === "email address" ? "Email Address" : "Phone Number",
        type: field === "email address" ? "email" : "tel",
        required: true
      }))
    }
  ];
}
function buildMemory(summary, recentMessages) {
  return {
    summary,
    recentMessages: Array.isArray(recentMessages) ? recentMessages : []
  };
}

function extractStructuredMemory(previousSummary, userMessage, intent) {
  const existingNeeds = previousSummary?.extracted_needs || {};
  const existingPreferences = previousSummary?.extracted_preferences || {};

  const nextNeeds = {
    ...existingNeeds,
    last_intent: intent.intent || null,
    last_service_slug: intent.serviceSlug || existingNeeds.last_service_slug || null,
    last_service_name: intent.serviceName || existingNeeds.last_service_name || null
  };

  const nextPreferences = {
    ...existingPreferences
  };

  const runningSummary = [
    previousSummary?.running_summary || "",
    `User asked: ${userMessage}`
  ]
    .filter(Boolean)
    .join("\n")
    .trim();

  return {
    runningSummary,
    extractedNeeds: nextNeeds,
    extractedPreferences: nextPreferences
  };
}

function buildReplyPayload({
  reply,
  followUpQuestion = "",
  intent = "general",
  riskLevel = "low",
  quickReplies = [],
  actionKeys = []
}) {
  return {
    reply: normalizeText(reply),
    follow_up_question: normalizeText(followUpQuestion),
    intent,
    risk_level: riskLevel,
    quick_replies: quickReplies.filter(Boolean),
    action_keys: actionKeys.filter(Boolean)
  };
}

function groupServicesByCategory(services = []) {
  const grouped = {};

  for (const service of services) {
    const category = service.category || "Services";
    if (!grouped[category]) grouped[category] = [];
    grouped[category].push(service);
  }

  return grouped;
}

function buildServicesReply(context) {
  const services = Array.isArray(context.services) ? context.services : [];

  if (!services.length) {
    return buildReplyPayload({
      reply:
        "We currently do not have any active services listed at the moment, but we can still help you by phone, email, or WhatsApp.",
      followUpQuestion: "Would you like to call Serenity, email us, WhatsApp us, or request a callback?",
      intent: "services",
      quickReplies: ["Request callback", "Call Serenity", "Email Serenity", "WhatsApp Us"],
      actionKeys: ["call_now", "email_now", "whatsapp_us", "request_callback"]
    });
  }

  const grouped = groupServicesByCategory(services);
  const categoryLines = Object.entries(grouped).map(([category, items]) => {
    const names = items.map((item) => item.name).join(", ");
    return `${titleCase(category)}: ${names}`;
  });

  const reply = `Here are the services we currently offer: ${categoryLines.join(" | ")}.`;

  const quickReplies = services.map((service) => service.name);

  return buildReplyPayload({
    reply,
    followUpQuestion:
      "You can tap any service name to learn more, book an appointment, or talk to someone.",
    intent: "services",
    quickReplies,
    actionKeys: ["request_callback", "request_appointment", "call_now", "email_now", "whatsapp_us"]
  });
}

function buildSingleServiceReply(service, pricingRows = []) {
  const description =
    service.long_description ||
    service.short_description ||
    "This service is available through Serenity Care Service.";

  const bestFor = service.best_for
    ? ` It is especially helpful for ${service.best_for}.`
    : "";

  const included = service.what_is_included
    ? ` What is included: ${service.what_is_included}.`
    : "";

  return buildReplyPayload({
    reply: `${service.name}: ${description}${bestFor}${included}`,
    followUpQuestion:
      `Would you like help with ${service.name}, book this service, or explore other services?`,
    intent: "service_detail",
    quickReplies: [
      `Book ${service.name}`,
      "Explore services",
      "Talk to someone"
    ],
    actionKeys: ["request_appointment", "request_callback", "call_now", "email_now", "whatsapp_us"]
  });
}

function buildPricingReply(context, pricingRows = [], service = null) {
  if (service) {
    return buildReplyPayload({
      reply: `Care details for ${service.name} depend on the kind of support needed, the schedule, visit frequency, and the level of care required. To guide you properly, Serenity can speak with you directly and help you choose the right next step.`,
      followUpQuestion:
        `Would you like to talk to someone about ${service.name}, book this service, or explore other services first?`,
      intent: "pricing",
      quickReplies: [
        `Book ${service.name}`,
        "Explore services",
        "Talk to someone"
      ],
      actionKeys: ["request_appointment", "request_callback", "call_now", "email_now", "whatsapp_us"]
    });
  }

  return buildReplyPayload({
    reply:
      "Care details depend on the kind of support needed, the schedule, how often care is needed, and the level of assistance required. To guide you properly, Serenity can speak with you directly and help you choose the right next step.",
    followUpQuestion:
      "Would you like to talk to someone about care options, book an appointment, or explore services first?",
    intent: "pricing",
    quickReplies: ["Talk to someone", "Explore services", "Book Appointment"],
    actionKeys: ["request_appointment", "request_callback", "call_now", "email_now", "whatsapp_us"]
  });
}

function buildFaqReply(faq) {
  return buildReplyPayload({
    reply: `${faq.question}: ${faq.answer_guidance}`,
    followUpQuestion:
      "Would you like to ask another question, explore services, or contact Serenity directly?",
    intent: "faq",
    quickReplies: ["Explore services", "Ask about pricing", "Get directions"],
    actionKeys: ["call_now", "email_now", "whatsapp_us", "request_callback"]
  });
}

function buildDirectionsReply(context) {
  const location = context.primaryLocation;
  const address = location
    ? [
        location.address_line_1,
        location.address_line_2,
        location.city,
        location.state,
        location.postal_code
      ]
        .filter(Boolean)
        .join(", ")
    : "our current listed location";

  const areaText = (context.serviceAreas || [])
    .map((row) => `${row.county_name}, ${row.state}`)
    .join(" | ");

  return buildReplyPayload({
    reply: `Serenity Care Service is located at ${address}. Current service area: ${areaText || "please contact us for service-area details"}.`,
    followUpQuestion:
      "Would you like directions, service availability details, or to contact Serenity?",
    intent: "directions",
    quickReplies: ["Explore services", "Call Serenity", "Request callback"],
    actionKeys: ["map_directions", "call_now", "email_now", "whatsapp_us"]
  });
}

function buildContactReply(context) {
  const phone = context.business?.primary_phone || "";
  const email = context.business?.primary_email || "";

  return buildReplyPayload({
    reply: `You can reach Serenity by phone at ${phone || "our main line"} or by email at ${email || "our support email"}.`,
    followUpQuestion:
      "Would you like to call, email, WhatsApp, request a callback, or continue exploring services?",
    intent: "contact",
    quickReplies: ["Request callback", "Explore services", "WhatsApp Us"],
    actionKeys: ["call_now", "email_now", "whatsapp_us", "request_callback"]
  });
}

function buildCallbackReply() {
  return buildReplyPayload({
    reply:
      "We can help you request a callback so Serenity can follow up with you directly about care needs or scheduling.",
    followUpQuestion:
      "Would you like to continue with a callback request, or explore services first?",
    intent: "callback",
    quickReplies: ["Explore services", "Ask about pricing", "Book Appointment"],
    actionKeys: ["request_callback", "call_now", "email_now", "whatsapp_us"]
  });
}

function buildAppointmentReply(intent) {
  const serviceText = intent.serviceName
    ? ` for ${intent.serviceName}`
    : "";

  return buildReplyPayload({
    reply: `We can help you book an appointment${serviceText} with Serenity Care Service.`,
    followUpQuestion:
      "Would you like to continue with booking, or explore more services first?",
    intent: "appointment",
    quickReplies: ["Explore services", "Ask about pricing", "Request callback"],
    actionKeys: ["request_appointment", "call_now", "email_now", "whatsapp_us"]
  });
}

async function maybeHandleDeterministicFlow({ context, intent, userMessage }) {
  const keyword = intent.keyword || userMessage || "";

  if (intent.intent === "callback") {
    return buildCallbackReply();
  }

  if (intent.intent === "appointment") {
    return buildAppointmentReply(intent);
  }

  if (intent.intent === "contact") {
    return buildContactReply(context);
  }

  if (intent.intent === "directions") {
    return buildDirectionsReply(context);
  }

  if (intent.intent === "services") {
    if (intent.serviceSlug) {
      const matchedServices = await getServicesData({ slug: intent.serviceSlug });
      const matchedService = matchedServices[0] || null;
      const pricingRows = matchedService
        ? await getPricingData({ serviceSlug: matchedService.slug })
        : [];

      if (matchedService) {
        return buildSingleServiceReply(matchedService, pricingRows);
      }
    }

    return buildServicesReply(context);
  }

  if (intent.intent === "service_detail" && intent.serviceSlug) {
    const matchedServices = await getServicesData({ slug: intent.serviceSlug });
    const matchedService = matchedServices[0] || null;

    if (matchedService) {
      const pricingRows = await getPricingData({ serviceSlug: matchedService.slug });
      return buildSingleServiceReply(matchedService, pricingRows);
    }
  }

  if (intent.intent === "pricing") {
    if (intent.serviceSlug) {
      const matchedServices = await getServicesData({ slug: intent.serviceSlug });
      const matchedService = matchedServices[0] || null;
      const pricingRows = matchedService
        ? await getPricingData({ serviceSlug: matchedService.slug })
        : [];

      if (matchedService) {
        return buildPricingReply(context, pricingRows, matchedService);
      }
    }

    const pricingRows = await getPricingData({ serviceNameKeyword: keyword });
    return buildPricingReply(context, pricingRows);
  }

  if (intent.intent === "faq" || intent.intent === "general") {
    const faqs = await getFaqData({ keyword });
    if (faqs.length) {
      return buildFaqReply(faqs[0]);
    }

    if (intent.serviceSlug) {
      const matchedServices = await getServicesData({ slug: intent.serviceSlug });
      const matchedService = matchedServices[0] || null;

      if (matchedService) {
        const pricingRows = await getPricingData({ serviceSlug: matchedService.slug });
        return buildSingleServiceReply(matchedService, pricingRows);
      }
    }
  }

  return null;
}

async function maybeLogRiskEvents({ context, sessionId, safety }) {
  if (!Array.isArray(safety.flags) || !safety.flags.length) return;

  for (const flag of safety.flags) {
    const matchingRule =
      (context.escalationRules || []).find(
        (rule) =>
          String(rule.trigger_type || "").toLowerCase() === String(flag.type || "").toLowerCase()
      ) || null;

    await createRiskEvent({
      slug: slugifyLite(`risk-${Date.now()}-${flag.type || "flag"}`),
      sessionId,
      messageId: null,
      ruleId: matchingRule?.id || null,
      severity: flag.severity || "medium",
      detectedText: flag.text || null,
      actionTaken: matchingRule ? "matched_escalation_rule" : "logged_flag"
    });
  }
}

export async function handleAssistantMessage({
  sessionToken,
  userMessage,
  userName = "",
  userEmail = "",
  userPhone = ""
}) {
  const session = await getOrCreateSession(sessionToken);

  if (!session?.id) {
    throw new Error("Database session could not be created or loaded.");
  }

  const context = await getAssistantContext();
  const summary = await getConversationSummary(session.id);
  const recentMessages = await getRecentMessages(session.id, 12);

  const intent = detectIntent(userMessage, context);
  const safety = detectSafetyFlags(userMessage);
  const extractedContact = extractContactDetails(userMessage);

  const nextUserName = normalizeText(userName || session.user_name || "");
  const nextUserEmail = normalizeText(userEmail || extractedContact.email || session.user_email || "");
  const nextUserPhone = normalizeText(userPhone || extractedContact.phone || session.user_phone || "");

  if (
    nextUserName !== normalizeText(session.user_name || "") ||
    nextUserEmail !== normalizeText(session.user_email || "") ||
    nextUserPhone !== normalizeText(session.user_phone || "")
  ) {
    await updateSessionContact(session.id, {
  userName: nextUserName || null,
  userEmail: nextUserEmail || null,
  userPhone: nextUserPhone || null
});
  }

  await insertConversationMessage({
    sessionId: session.id,
    role: "user",
    messageText: userMessage,
    messageJson: {
      text: userMessage,
      lead_capture: {
        user_name: nextUserName || null,
        user_email: nextUserEmail || null,
        user_phone: nextUserPhone || null
      }
    },
    intentDetected: intent.intent || null,
    confidenceScore: intent.confidence || null,
    riskFlags: safety.flags || []
  });

  const missingLeadFields = [];

  if (!nextUserEmail) {
    missingLeadFields.push("email address");
  }

  if (!nextUserPhone) {
    missingLeadFields.push("phone number");
  }

  if (missingLeadFields.length) {
    const leadCapturePayload = buildLeadCaptureReply(missingLeadFields);

    const finalPayload = {
      reply: leadCapturePayload.reply || "",
      follow_up_question: leadCapturePayload.follow_up_question || "",
      intent: leadCapturePayload.intent || "lead_capture",
      risk_level: leadCapturePayload.risk_level || safety.riskLevel || "low",
      quick_replies: Array.isArray(leadCapturePayload.quick_replies)
        ? leadCapturePayload.quick_replies
        : [],
      actions: buildLeadCaptureActions(missingLeadFields)
    };

    await insertConversationMessage({
      sessionId: session.id,
      role: "assistant",
      messageText: finalPayload.reply || "",
      messageJson: finalPayload,
      intentDetected: finalPayload.intent || null,
      confidenceScore: intent.confidence || null,
      riskFlags: safety.flags || []
    });

    await touchSession(
      session.id,
      finalPayload.intent || "lead_capture",
      finalPayload.risk_level || safety.riskLevel || "low"
    );

    const nextMemory = extractStructuredMemory(summary, userMessage, {
      ...intent,
      intent: "lead_capture"
    });

    await upsertConversationSummary({
      sessionId: session.id,
      runningSummary: nextMemory.runningSummary,
      extractedNeeds: {
  ...nextMemory.extractedNeeds,
  lead_capture_required: true,
  pending_lead_intent: intent,
  pending_lead_message: userMessage,
  missing_lead_fields: missingLeadFields,
  user_email: nextUserEmail || null,
  user_phone: nextUserPhone || null
},
      extractedPreferences: nextMemory.extractedPreferences
    });

    await maybeLogRiskEvents({
      context,
      sessionId: session.id,
      safety
    });

    return finalPayload;
  }
  const pendingLeadIntent = summary?.extracted_needs?.pending_lead_intent || null;
const pendingLeadMessage = summary?.extracted_needs?.pending_lead_message || "";

const effectiveIntent =
  summary?.extracted_needs?.lead_capture_required && pendingLeadIntent
    ? pendingLeadIntent
    : intent;

const effectiveUserMessage =
  summary?.extracted_needs?.lead_capture_required && pendingLeadMessage
    ? pendingLeadMessage
    : userMessage;

 let modelPayload = await maybeHandleDeterministicFlow({
  context,
  intent: effectiveIntent,
  userMessage: effectiveUserMessage
});

  if (!modelPayload) {
    const memory = buildMemory(summary, recentMessages);

    if (!openai) {
      modelPayload = buildReplyPayload({
        reply:
          "I can help you explore services, contact options, directions, and frequently asked questions. Tell me what you would like help with.",
        followUpQuestion:
          "Would you like to explore services, get directions, or contact Serenity?",
        intent: intent.intent || "general",
        riskLevel: safety.riskLevel || "low",
        quickReplies: ["Explore services", "Ask about pricing", "Get directions", "Request callback"],
        actionKeys: ["call_now", "email_now", "whatsapp_us", "request_callback"]
      });
    } else {
      try {
        const prompt = buildPrompt({
          context,
          session: {
            ...session,
            user_name: nextUserName || session.user_name || null,
            user_email: nextUserEmail || session.user_email || null,
            user_phone: nextUserPhone || session.user_phone || null
          },
          memory,
          userMessage,
          intent,
          safety
        });

        const response = await openai.responses.create({
          model: env.openAiModel,
          input: prompt
        });

        const rawText =
          response.output_text ||
          response.output
            ?.map((item) => item?.content?.map((c) => c?.text || "").join(""))
            .join("") ||
          "";

        modelPayload = normalizeAssistantJson(rawText);
      } catch (error) {
        console.error("[OPENAI ERROR]", error.message);

        modelPayload = buildReplyPayload({
          reply:
            "I can still help you with services, directions, and contact options. Let me know which area you want to continue with.",
          followUpQuestion:
            "Would you like to explore services, get directions, or request a callback?",
          intent: intent.intent || "general",
          riskLevel: safety.riskLevel || "low",
          quickReplies: ["Explore services", "Ask about pricing", "Get directions", "Request callback"],
          actionKeys: ["call_now", "email_now", "whatsapp_us", "request_callback"]
        });
      }
    }
  }

let actions = [];

// preserve lead capture form if present
if (Array.isArray(modelPayload.actions) && modelPayload.actions.length) {
  actions = modelPayload.actions;
} else {
  const actionKeys = Array.isArray(modelPayload.action_keys)
    ? modelPayload.action_keys
    : [];

  actions = buildActions(context, actionKeys);
}
  const finalPayload = {
    reply: modelPayload.reply || "",
    follow_up_question: modelPayload.follow_up_question || "",
    intent: modelPayload.intent || intent.intent || "general",
    risk_level: modelPayload.risk_level || safety.riskLevel || "low",
    quick_replies: Array.isArray(modelPayload.quick_replies)
      ? modelPayload.quick_replies
      : [],
    actions
  };

  await insertConversationMessage({
    sessionId: session.id,
    role: "assistant",
    messageText: finalPayload.reply || "",
    messageJson: finalPayload,
    intentDetected: finalPayload.intent || null,
    confidenceScore: intent.confidence || null,
    riskFlags: safety.flags || []
  });

  await touchSession(
    session.id,
    finalPayload.intent || intent.intent || null,
    finalPayload.risk_level || safety.riskLevel || "low"
  );

  const nextMemory = extractStructuredMemory(summary, userMessage, intent);
await upsertConversationSummary({
  sessionId: session.id,
  runningSummary: nextMemory.runningSummary,
  extractedNeeds: {
    ...nextMemory.extractedNeeds,
    lead_capture_required: false,
    pending_lead_intent: null,
    pending_lead_message: null,
    user_email: nextUserEmail || null,
    user_phone: nextUserPhone || null
  },
  extractedPreferences: nextMemory.extractedPreferences
});

  await maybeLogRiskEvents({
    context,
    sessionId: session.id,
    safety
  });

  return finalPayload;
}