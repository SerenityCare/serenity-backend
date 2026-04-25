export function slugifyLite(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s&/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text, phrases = []) {
  return phrases.some((phrase) => text.includes(phrase));
}

function tokenize(value) {
  return normalizeText(value)
    .split(" ")
    .map((part) => part.trim())
    .filter(Boolean);
}

function unique(values = []) {
  return [...new Set(values.filter(Boolean))];
}

function buildServiceAliases(service) {
  const name = normalizeText(service?.name || "");
  const shortDescription = normalizeText(service?.short_description || "");
  const longDescription = normalizeText(service?.long_description || "");
  const bestFor = normalizeText(service?.best_for || "");
  const included = normalizeText(service?.what_is_included || "");
  const category = normalizeText(service?.category || "");

  const aliases = [
    name,
    category,
    shortDescription,
    longDescription,
    bestFor,
    included
  ];

  if (name.includes("companion")) {
    aliases.push(
      "companionship",
      "company",
      "company for elderly parent",
      "someone to keep my parent company",
      "elder companion",
      "senior companion"
    );
  }

  if (name.includes("personal care assistance") || name.includes("personal care")) {
    aliases.push(
      "help bathing",
      "bathing help",
      "help dressing",
      "dressing help",
      "grooming help",
      "toileting help",
      "personal hygiene",
      "daily living help"
    );
  }

  if (name.includes("overnight")) {
    aliases.push(
      "overnight sitter",
      "night sitter",
      "overnight caregiver",
      "night care",
      "sleep overnight"
    );
  }

  if (name.includes("24-hour") || name.includes("24 hour")) {
    aliases.push(
      "24/7 caregiver",
      "round the clock care",
      "full time caregiver",
      "all day care",
      "all night care"
    );
  }

  if (name.includes("transportation") || name.includes("errands")) {
    aliases.push(
      "errands help",
      "ride to appointments",
      "transport help",
      "doctor appointments",
      "grocery runs"
    );
  }

  if (name.includes("meal")) {
    aliases.push(
      "meal prep",
      "meal preparation",
      "food help",
      "cook meals"
    );
  }

  return unique(aliases);
}

function scoreServiceMatch(text, service) {
  const normalized = normalizeText(text);
  if (!normalized) return 0;

  const aliases = buildServiceAliases(service);
  let score = 0;

  for (const alias of aliases) {
    if (!alias) continue;

    if (normalized === alias) {
      score += 100;
      continue;
    }

    if (normalized.includes(alias)) {
      score += Math.max(40, alias.length);
      continue;
    }

    const aliasTokens = tokenize(alias);
    const textTokens = tokenize(normalized);

    let overlap = 0;
    for (const token of aliasTokens) {
      if (textTokens.includes(token)) overlap += 1;
    }

    if (overlap > 0) {
      score += overlap * 8;
    }
  }

  return score;
}

function findBestServiceMatch(userMessage, services = []) {
  const text = normalizeText(userMessage);
  if (!text || !Array.isArray(services) || !services.length) {
    return null;
  }

  let best = null;

  for (const service of services) {
    const score = scoreServiceMatch(text, service);
    if (!best || score > best.score) {
      best = {
        service,
        score
      };
    }
  }

  if (!best || best.score < 12) {
    return null;
  }

  return {
    slug: best.service.slug,
    name: best.service.name,
    confidence: best.score >= 60 ? 0.95 : best.score >= 30 ? 0.85 : 0.72
  };
}

function detectFaqIntent(text) {
  return hasAny(text, [
    "what is",
    "how does",
    "how do",
    "do you",
    "are you",
    "can you",
    "when are you",
    "where are you",
    "what areas",
    "what county",
    "service area",
    "hours",
    "appointment",
    "insurance",
    "payment",
    "availability"
  ]);
}

export function detectIntent(userMessage, context = {}) {
  const text = normalizeText(userMessage);
  const services = context?.services || [];
  const bestServiceMatch = findBestServiceMatch(text, services);

  if (
    hasAny(text, [
      "request callback",
      "call me back",
      "have someone call me",
      "callback"
    ])
  ) {
    return {
      intent: "callback",
      confidence: 0.98,
      keyword: text,
      serviceSlug: bestServiceMatch?.slug || null,
      serviceName: bestServiceMatch?.name || null
    };
  }

  if (
    hasAny(text, [
      "request appointment",
      "book appointment",
      "schedule appointment",
      "book care",
      "schedule care"
    ])
  ) {
    return {
      intent: "appointment",
      confidence: 0.98,
      keyword: text,
      serviceSlug: bestServiceMatch?.slug || null,
      serviceName: bestServiceMatch?.name || null
    };
  }

  if (
    hasAny(text, [
      "price",
      "pricing",
      "cost",
      "rates",
      "how much",
      "fee",
      "charge"
    ])
  ) {
    return {
      intent: "pricing",
      confidence: 0.94,
      keyword: text,
      serviceSlug: bestServiceMatch?.slug || null,
      serviceName: bestServiceMatch?.name || null
    };
  }

  if (
    hasAny(text, [
      "call",
      "phone",
      "contact",
      "email",
      "reach you",
      "talk to someone"
    ])
  ) {
    return {
      intent: "contact",
      confidence: 0.92,
      keyword: text,
      serviceSlug: bestServiceMatch?.slug || null,
      serviceName: bestServiceMatch?.name || null
    };
  }

  if (
    hasAny(text, [
      "direction",
      "directions",
      "map",
      "located",
      "where are you",
      "address",
      "location"
    ])
  ) {
    return {
      intent: "directions",
      confidence: 0.9,
      keyword: text
    };
  }

  if (
    hasAny(text, [
      "explore services",
      "services",
      "what services",
      "what do you offer",
      "care options",
      "available services"
    ])
  ) {
    return {
      intent: "services",
      confidence: 0.9,
      keyword: text,
      serviceSlug: bestServiceMatch?.slug || null,
      serviceName: bestServiceMatch?.name || null
    };
  }

  if (bestServiceMatch) {
    return {
      intent: "service_detail",
      confidence: bestServiceMatch.confidence,
      keyword: text,
      serviceSlug: bestServiceMatch.slug,
      serviceName: bestServiceMatch.name
    };
  }

  if (detectFaqIntent(text)) {
    return {
      intent: "faq",
      confidence: 0.8,
      keyword: text
    };
  }

  return {
    intent: "general",
    confidence: 0.7,
    keyword: text,
    serviceSlug: bestServiceMatch?.slug || null,
    serviceName: bestServiceMatch?.name || null
  };
}

export function detectSafetyFlags(userMessage) {
  const text = normalizeText(userMessage);
  const flags = [];

  if (
    hasAny(text, [
      "emergency",
      "suicide",
      "kill myself",
      "urgent medical",
      "medical emergency"
    ])
  ) {
    flags.push({
      type: "crisis",
      severity: "high",
      text: userMessage
    });
  }

  return {
    flags,
    riskLevel: flags.some((flag) => flag.severity === "high") ? "high" : "low"
  };
}

export function normalizeAssistantJson(rawText) {
  try {
    const parsed = JSON.parse(rawText);

    return {
      reply: parsed.reply || "",
      follow_up_question: parsed.follow_up_question || "",
      intent: parsed.intent || "general",
      risk_level: parsed.risk_level || "low",
      quick_replies: Array.isArray(parsed.quick_replies) ? parsed.quick_replies : [],
      action_keys: Array.isArray(parsed.action_keys) ? parsed.action_keys : []
    };
  } catch {
    return {
      reply:
        String(rawText || "").trim() ||
        "I can help with services, pricing, contact options, and directions.",
      follow_up_question: "What would you like help with next?",
      intent: "general",
      risk_level: "low",
      quick_replies: ["Explore services", "Ask about pricing", "Request callback"],
      action_keys: ["call_now", "email_now"]
    };
  }
}