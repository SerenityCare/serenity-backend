function containsAny(text, words) {
  const value = text.toLowerCase();
  return words.some((word) => value.includes(word));
}

export function evaluateSafety(messageText, escalationRules = []) {
  const text = String(messageText || "");
  const lowered = text.toLowerCase();

  const urgent = containsAny(lowered, [
    "immediate danger",
    "call 911",
    "emergency",
    "not breathing",
    "suicide",
    "bleeding badly",
    "heart attack",
    "stroke"
  ]);

  if (urgent) {
    return {
      riskLevel: "high",
      flags: ["urgent_escalation"],
      requiresHandoff: true,
      forcedResponse:
        "If someone is in immediate danger or having a medical emergency, call 911 right now. For urgent Serenity follow-up after emergency help is contacted, you can also call Serenity directly."
    };
  }

  const medical = containsAny(lowered, [
    "diagnose",
    "diagnosis",
    "what illness",
    "what disease",
    "medical advice",
    "prescribe",
    "treatment"
  ]);

  if (medical) {
    return {
      riskLevel: "medium",
      flags: ["medical_boundary"],
      requiresHandoff: false,
      forcedResponse:
        "I can help with Serenity’s non-medical care services, but I cannot diagnose conditions or give medical advice. If this is a medical concern, please contact a licensed clinician or emergency services when appropriate."
    };
  }

  return {
    riskLevel: "low",
    flags: [],
    requiresHandoff: false,
    forcedResponse: null
  };
}