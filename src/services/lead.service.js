import {
  formatAppointmentNotification,
  formatLeadNotification,
  sendRequestNotifications
} from "./notification.service.js";

import {
  createAppointmentRequest,
  createLeadRequest
} from "../repositories/leads.repo.js";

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

  if (cleanText(payload.email) && !isValidEmail(payload.email)) {
    errors.email = "Please enter a valid email address.";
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

  const normalizedDesiredService = cleanText(payload.desiredService);
  if (!normalizedDesiredService) {
    errors.desired_service = "Please choose the service you want.";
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

export async function submitLead(payload = {}) {
  validateLeadPayload(payload);

  const lead = await createLeadRequest({
    slug: slug("lead"),
    sessionId: payload.sessionId || null,
    fullName: cleanText(payload.fullName),
    phone: normalizePhone(payload.phone),
    email: cleanText(payload.email),
    preferredContactMethod: cleanText(payload.preferredContactMethod),
    preferredContactTime: cleanText(payload.preferredContactTime),
    serviceInterest: cleanText(payload.serviceInterestRaw) || cleanText(payload.serviceInterest),
    county: cleanText(payload.county),
    message: cleanText(payload.message)
  });

  sendRequestNotifications(formatLeadNotification(lead)).catch((error) => {
    console.error("[lead notification error]", error.message);
  });

  return lead;
}

export async function submitAppointment(payload = {}) {
  validateAppointmentPayload(payload);

  const appointment = await createAppointmentRequest({
    slug: slug("appt"),
    sessionId: payload.sessionId || null,
    fullName: cleanText(payload.fullName),
    phone: normalizePhone(payload.phone),
    email: cleanText(payload.email),
    desiredService: cleanText(payload.desiredServiceRaw) || cleanText(payload.desiredService),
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