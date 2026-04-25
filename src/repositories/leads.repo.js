import {
  insertRows,
  selectRows
} from "../config/db.js";

export async function createLeadRequest({
  sessionId = null,
  fullName = null,
  phone = null,
  email = null,
  preferredContactMethod = null,
  preferredContactTime = null,
  serviceInterest = null,
  county = null,
  message = null,
  slug
}) {
  const rows = await insertRows("lead_requests", {
    slug,
    session_id: sessionId,
    full_name: fullName,
    phone,
    email,
    preferred_contact_method: preferredContactMethod,
    preferred_contact_time: preferredContactTime,
    service_interest: serviceInterest,
    county,
    message,
    status: "new"
  });

  return rows[0] || null;
}

export async function createAppointmentRequest({
  sessionId = null,
  fullName = null,
  phone = null,
  email = null,
  desiredService = null,
  desiredDatetimeText = null,
  locationPreference = null,
  notes = null,
  slug
}) {
  const rows = await insertRows("appointment_requests", {
    slug,
    session_id: sessionId,
    full_name: fullName,
    phone,
    email,
    desired_service: desiredService,
    desired_datetime_text: desiredDatetimeText,
    location_preference: locationPreference,
    notes,
    status: "pending"
  });

  return rows[0] || null;
}

export async function getLeadQueue() {
  const rows = await selectRows({
    table: "lead_requests",
    columns: "*",
    orderBy: "created_at",
    ascending: false
  });

  return rows || [];
}

export async function getAppointmentQueue() {
  const rows = await selectRows({
    table: "appointment_requests",
    columns: "*",
    orderBy: "created_at",
    ascending: false
  });

  return rows || [];
}