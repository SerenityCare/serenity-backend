import {
  formatAppointmentNotification,
  formatLeadNotification,
  sendRequestNotifications
} from "./notification.service.js";

import {
  createAppointmentRequest,
  createCallbackRequest
} from "../repositories/leads.repo.js";
import { getServices } from "../repositories/assistant.repo.js";

class ValidationError extends Error {
  constructor(message, errors = {}) {
    super(message);
    this.name = "ValidationError";
    this.status = 400;
    this.errors = errors;
  }
}

function slug(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function cleanText(value) {
  const next = String(value ?? "").trim();
  return next || null;
}

function serviceKey(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

async function resolveBookedService(desiredService, suppliedServiceId, errorField = "desired_service") {
  const services = await getServices();
  if (suppliedServiceId) {
    const selected = services.find((service) => service.id === suppliedServiceId);
    if (!selected) {
      throw new ValidationError("Validation failed", {
        [errorField]: "Please choose an available service."
      });
    }
    return selected;
  }

  const wanted = serviceKey(desiredService);
  const matches = services.filter(
    (service) => serviceKey(service.name) === wanted || serviceKey(service.slug) === wanted
  );
  if (matches.length !== 1) {
    throw new ValidationError("Validation failed", {
      [errorField]: "The selected service could not be matched uniquely. Please choose it again."
    });
  }
  return matches[0];
}

function cleanList(value) {
  if (!Array.isArray(value)) return [];
  return value.map(cleanText).filter(Boolean);
}

async function resolveBookedServices({
  desiredService,
  desiredServices = [],
  suppliedServiceId,
  suppliedServiceIds = [],
  errorField = "desired_service"
}) {
  const services = await getServices();
  const selected = [];
  const seen = new Set();
  const add = (service) => {
    if (service && !seen.has(service.id)) {
      seen.add(service.id);
      selected.push(service);
    }
  };

  for (const id of [cleanText(suppliedServiceId), ...cleanList(suppliedServiceIds)]) {
    if (!id) continue;
    const match = services.find((service) => service.id === id);
    if (!match) {
      throw new ValidationError("Validation failed", {
        [errorField]: "One or more selected services are no longer available."
      });
    }
    add(match);
  }

  for (const rawName of [cleanText(desiredService), ...cleanList(desiredServices)]) {
    if (!rawName || rawName === "__other__") continue;
    const wanted = serviceKey(rawName);
    const matches = services.filter(
      (service) => serviceKey(service.name) === wanted || serviceKey(service.slug) === wanted
    );
    if (matches.length !== 1) {
      throw new ValidationError("Validation failed", {
        [errorField]: `The service "${rawName}" could not be matched uniquely. Please choose it again.`
      });
    }
    add(matches[0]);
  }

  if (!selected.length) {
    throw new ValidationError("Validation failed", {
      [errorField]: "Please choose at least one available service."
    });
  }

  return selected;
}

function normalizePhone(value) {
  const original = String(value ?? "").trim();
  if (!original) return null;

  return original
    .replace(/\s+/g, " ")
    .replace(/[^\d+\-() ]/g, "")
    .trim();
}

function isValidEmail(value) {
  const email = String(value ?? "").trim();
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isLikelyPhone(value) {
  const phone = String(value ?? "").trim();
  if (!phone) return false;

  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return false;

  return /^[+]?[\d()\-\s]+$/.test(phone);
}

function buildDesiredDatetimeText({
  desiredDatetimeText,
  appointmentDate,
  appointmentTime
}) {
  const direct = cleanText(desiredDatetimeText);
  if (direct) return direct;

  const date = cleanText(appointmentDate);
  const time = cleanText(appointmentTime);

  if (date && time) return `${date} ${time}`;
  if (date) return date;
  if (time) return time;

  return null;
}

function validateLeadPayload(payload = {}) {
  const errors = {};

  if (!cleanText(payload.fullName)) {
    errors.full_name = "Please enter your full name.";
  }

  if (!cleanText(payload.phone)) {
    errors.phone = "Please enter your phone number.";
  } else if (!isLikelyPhone(payload.phone)) {
    errors.phone = "Please enter a valid phone number like +1 8760901234.";
  }

  if (!cleanText(payload.email)) {
    errors.email = "Please enter your email address.";
  } else if (!isValidEmail(payload.email)) {
    errors.email = "Please enter a valid email address.";
  }

  if (!cleanText(payload.serviceInterest)) {
    errors.service_interest = "Please choose the service you are interested in.";
  }

  if (!cleanText(payload.serviceInterestRaw) && cleanText(payload.serviceInterest) === "__other__") {
    errors.service_interest_other = "Please enter the other service you need.";
  }

  if (Object.keys(errors).length) {
    throw new ValidationError("Validation failed", errors);
  }
}

function validateAppointmentPayload(payload = {}) {
  const errors = {};

  if (!cleanText(payload.fullName)) {
    errors.full_name = "Please enter your full name.";
  }

  if (!cleanText(payload.phone)) {
    errors.phone = "Please enter your phone number.";
  } else if (!isLikelyPhone(payload.phone)) {
    errors.phone = "Please enter a valid phone number like +1 8760901234.";
  }

  if (!cleanText(payload.email)) {
    errors.email = "Please enter your email address.";
  } else if (!isValidEmail(payload.email)) {
    errors.email = "Please enter a valid email address.";
  }

  if (!cleanText(payload.desiredServiceRaw) && cleanText(payload.desiredService) === "__other__") {
    errors.desired_service_other = "Please enter the service you want to book.";
  }

  const hasServiceSelection = Boolean(
    cleanText(payload.desiredService) ||
      cleanText(payload.serviceId) ||
      cleanList(payload.desiredServices).length ||
      cleanList(payload.serviceIds).length
  );
  if (!hasServiceSelection) {
    errors.desired_service = "Please choose at least one service.";
  }

  if (!cleanText(payload.appointmentDate)) {
    errors.appointment_date = "Please choose a preferred date.";
  }

  if (!cleanText(payload.appointmentTime)) {
    errors.appointment_time = "Please choose a preferred time.";
  }

  if (Object.keys(errors).length) {
    throw new ValidationError("Validation failed", errors);
  }
}

export async function submitCallback(payload = {}) {
  validateLeadPayload(payload);
  const callbackService = await resolveBookedService(
    cleanText(payload.serviceInterest),
    cleanText(payload.serviceId),
    "service_interest"
  );

  const callback = await createCallbackRequest({
    slug: slug("callback"),
    sessionId: payload.sessionId || null,
    careClientId: cleanText(payload.careClientId),
    fullName: cleanText(payload.fullName),
    phone: normalizePhone(payload.phone),
    email: cleanText(payload.email),
    preferredContactMethod: cleanText(payload.preferredContactMethod),
    preferredContactTime: cleanText(payload.preferredContactTime),
    serviceInterest: callbackService.name,
    serviceId: callbackService.id,
    county: cleanText(payload.county),
    message: cleanText(payload.message),
    authenticatedUserId: cleanText(payload.authenticatedUserId)
  });

  sendRequestNotifications(formatLeadNotification(callback)).catch((error) => {
    console.error("[callback notification error]", error.message);
  });

  return callback;
}

export async function submitAppointment(payload = {}) {
  validateAppointmentPayload(payload);
  const requestedNames = cleanList(payload.desiredServices);
  const primaryRequestedName =
    cleanText(payload.desiredServiceRaw) || cleanText(payload.desiredService);
  const bookedServices = await resolveBookedServices({
    desiredService: primaryRequestedName,
    desiredServices: requestedNames,
    suppliedServiceId: cleanText(payload.serviceId),
    suppliedServiceIds: cleanList(payload.serviceIds)
  });
  const bookedService = bookedServices[0];

  const appointment = await createAppointmentRequest({
    slug: slug("appt"),
    sessionId: payload.sessionId || null,
    fullName: cleanText(payload.fullName),
    phone: normalizePhone(payload.phone),
    email: cleanText(payload.email),
    desiredService: bookedService.name,
    serviceId: bookedService.id,
    serviceIds: bookedServices.map((service) => service.id),
    authenticatedUserId: cleanText(payload.authenticatedUserId),
    callbackRequestId: cleanText(payload.callbackRequestId),
    desiredDatetimeText: buildDesiredDatetimeText({
      desiredDatetimeText: payload.desiredDatetimeText,
      appointmentDate: payload.appointmentDate,
      appointmentTime: payload.appointmentTime
    }),
    locationPreference: cleanText(payload.locationPreference),
    notes: cleanText(payload.notes)
  });

  sendRequestNotifications(formatAppointmentNotification(appointment)).catch((error) => {
    console.error("[appointment notification error]", error.message);
  });

  return appointment;
}

export { ValidationError };
