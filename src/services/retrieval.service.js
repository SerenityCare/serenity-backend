import * as repo from "../repositories/assistant.repo.js";

const CACHE_TTL_MS = 30000;

let assistantContextCache = {
  value: null,
  expiresAt: 0
};

function now() {
  return Date.now();
}

function isCacheValid(cache) {
  return Boolean(cache.value) && cache.expiresAt > now();
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function includesText(source, keyword) {
  return normalizeText(source).includes(normalizeText(keyword));
}

function sortByServiceName(rows = []) {
  return [...rows].sort((a, b) =>
    String(a?.service_name || a?.name || "").localeCompare(String(b?.service_name || b?.name || ""))
  );
}

export async function getAssistantContext(forceRefresh = false) {
  if (!forceRefresh && isCacheValid(assistantContextCache)) {
    return assistantContextCache.value;
  }

  const [
    business,
    contacts,
    primaryLocation,
    serviceAreas,
    actions,
    prompts,
    rules,
    services,
    pricing,
    faqs,
    escalationRules
  ] = await Promise.all([
    repo.getBusinessProfile(),
    repo.getContactChannels(),
    repo.getPrimaryLocation(),
    repo.getServiceAreas(),
    repo.getAssistantActions(),
    repo.getAssistantPrompts(),
    repo.getAssistantRules(),
    repo.getServices(),
    repo.getPricing(),
    repo.getFaqs(),
    repo.getEscalationRules()
  ]);

  const value = {
    business,
    contacts,
    primaryLocation,
    serviceAreas,
    actions,
    prompts,
    rules,
    services,
    pricing,
    faqs,
    escalationRules
  };

  assistantContextCache = {
    value,
    expiresAt: now() + CACHE_TTL_MS
  };

  return value;
}

export async function getAssistantConfigData() {
  const context = await getAssistantContext();

  return {
    business: context.business,
    contacts: context.contacts,
    primaryLocation: context.primaryLocation
  };
}

export async function getServicesData({
  slug = null,
  category = null,
  keyword = null
} = {}) {
  const context = await getAssistantContext();
  let rows = Array.isArray(context.services) ? [...context.services] : [];

  if (slug) {
    rows = rows.filter((row) => row.slug === slug);
    return rows;
  }

  if (category) {
    rows = rows.filter((row) => normalizeText(row.category) === normalizeText(category));
    return rows;
  }

  if (keyword) {
    rows = rows.filter((row) =>
      includesText(row.name, keyword) ||
      includesText(row.short_description, keyword) ||
      includesText(row.long_description, keyword) ||
      includesText(row.best_for, keyword) ||
      includesText(row.what_is_included, keyword) ||
      includesText(row.category, keyword)
    );
    return rows;
  }

  return rows;
}

export async function getPricingData({
  serviceSlug = null,
  serviceNameKeyword = null
} = {}) {
  const context = await getAssistantContext();
  let rows = Array.isArray(context.pricing) ? [...context.pricing] : [];

  if (serviceSlug) {
    rows = rows.filter((row) => row.service_slug === serviceSlug);
    return sortByServiceName(rows);
  }

  if (serviceNameKeyword) {
    rows = rows.filter((row) =>
      includesText(row.service_name, serviceNameKeyword) ||
      includesText(row.pricing_display, serviceNameKeyword) ||
      includesText(row.pricing_label, serviceNameKeyword) ||
      includesText(row.disclaimer_text, serviceNameKeyword)
    );
    return sortByServiceName(rows);
  }

  return sortByServiceName(rows);
}

export async function getFaqData({
  topic = null,
  keyword = null
} = {}) {
  const context = await getAssistantContext();
  let rows = Array.isArray(context.faqs) ? [...context.faqs] : [];

  if (topic) {
    rows = rows.filter((row) => normalizeText(row.topic) === normalizeText(topic));
    return rows;
  }

  if (keyword) {
    rows = rows.filter((row) =>
      includesText(row.question, keyword) ||
      includesText(row.answer_guidance, keyword) ||
      includesText(row.topic, keyword)
    );
    return rows;
  }

  return rows;
}