function containsAny(text, words) {
  const value = text.toLowerCase();
  return words.some((word) => value.includes(word));
}

export function detectIntent(messageText) {
  const text = String(messageText || "").trim();

  if (!text) {
    return {
      intent: "unknown",
      confidence: 0.1
    };
  }

  if (containsAny(text, ["price", "pricing", "cost", "how much", "$"])) {
    return { intent: "pricing", confidence: 0.88 };
  }

  if (containsAny(text, ["service", "help with", "offer", "care", "bathing", "dressing"])) {
    return { intent: "service_match", confidence: 0.84 };
  }

  if (containsAny(text, ["where", "location", "map", "directions", "address"])) {
    return { intent: "location_help", confidence: 0.9 };
  }

  if (containsAny(text, ["call", "phone", "email", "contact", "reach"])) {
    return { intent: "contact_help", confidence: 0.86 };
  }

  if (containsAny(text, ["appointment", "book", "schedule", "visit", "callback"])) {
    return { intent: "appointment_request", confidence: 0.84 };
  }

  if (containsAny(text, ["emergency", "danger", "911", "urgent", "immediate danger"])) {
    return { intent: "urgent_escalation", confidence: 0.95 };
  }

  return {
    intent: "general",
    confidence: 0.55
  };
}