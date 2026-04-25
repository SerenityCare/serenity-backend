function fallbackActionMap(context) {
  const phone = context.business?.primary_phone || "";
  const email = context.business?.primary_email || "";
  const whatsapp = context.business?.primary_phone || "";
  const primaryLocation =
    (context.serviceAreas || []).find((loc) => loc.is_primary) ||
    context.primaryLocation ||
    context.locations?.[0] ||
    null;

  const normalizedWhatsapp = String(whatsapp || "").replace(/[^\d]/g, "");

  return {
    call_now: {
      type: "call",
      label: "Call Serenity",
      url: phone ? `tel:${phone}` : ""
    },
    email_now: {
      type: "email",
      label: "Email Serenity",
      url: email ? `mailto:${email}` : ""
    },
    whatsapp_us: {
      type: "whatsapp",
      label: "WhatsApp Us",
      url: normalizedWhatsapp
        ? `https://wa.me/${normalizedWhatsapp}?text=${encodeURIComponent("Hello Serenity Care Service, I would like help.")}`
        : ""
    },
    map_directions: {
      type: "map",
      label: "Get Directions",
      url: primaryLocation?.google_maps_url || ""
    },
    request_callback: {
      type: "callback",
      label: "Call me back",
      url: ""
    },
    request_appointment: {
      type: "appointment",
      label: "Book Appointment",
      url: ""
    }
  };
}

export function buildActions(context, actionKeys = []) {
  const dbActions = {};

  for (const action of context.actions || []) {
    dbActions[action.action_key] = {
      type: action.action_type,
      label: action.label,
      url: action.template_url || "",
      template_text: action.template_text || "",
      requires_confirmation: action.requires_confirmation || false
    };
  }

  const fallback = fallbackActionMap(context);
  const combined = {
    ...fallback,
    ...dbActions
  };

  return actionKeys
    .map((key) => combined[key])
    .filter(Boolean);
}