import { getOrCreateSession } from "../repositories/conversation.repo.js";
import { submitAppointment, submitCallback, ValidationError } from "../services/lead.service.js";

function isValidationError(error) {
  return (
    error instanceof ValidationError ||
    error?.name === "ValidationError" ||
    error?.status === 400
  );
}

function sendError(res, label, error) {
  console.error(`[${label}]`, error.message);

  if (isValidationError(error)) {
    return res.status(400).json({
      error: error.message || "Validation failed",
      errors: error.errors || {}
    });
  }

  return res.status(500).json({
    error: label === "CALLBACK ERROR"
      ? "Failed to create callback request"
      : "Failed to create appointment request",
    detail: error.message
  });
}

export async function createCallback(req, res) {
  try {
    const sessionToken = req.body?.session_token || null;
    let sessionId = null;

    if (sessionToken) {
      const session = await getOrCreateSession(sessionToken);
      sessionId = session?.id || null;
    }

    const callback = await submitCallback({
      sessionId,
      careClientId: req.body?.care_client_id || null,
      fullName: req.body?.full_name || null,
      phone: req.body?.phone || null,
      email: req.body?.email || null,
      preferredContactMethod: req.body?.preferred_contact_method || null,
      preferredContactTime: req.body?.preferred_contact_time || null,
      serviceInterest: req.body?.service_interest || null,
      serviceId: req.body?.service_id || null,
      serviceInterestRaw: req.body?.service_interest_other || null,
      county: req.body?.county || null,
      message: req.body?.message || null,
      authenticatedUserId: req.authUser?.id || null
    });

    res.status(201).json({
      success: true,
      callback
    });
  } catch (error) {
    return sendError(res, "CALLBACK ERROR", error);
  }
}

export async function createAppointment(req, res) {
  try {
    const sessionToken = req.body?.session_token || null;
    let sessionId = null;

    if (sessionToken) {
      const session = await getOrCreateSession(sessionToken);
      sessionId = session?.id || null;
    }

    const appointment = await submitAppointment({
      sessionId,
      fullName: req.body?.full_name || null,
      phone: req.body?.phone || null,
      email: req.body?.email || null,
      desiredService: req.body?.desired_service || null,
      desiredServices: Array.isArray(req.body?.desired_services) ? req.body.desired_services : [],
      desiredServiceRaw: req.body?.desired_service_other || null,
      serviceId: req.body?.service_id || null,
      serviceIds: Array.isArray(req.body?.service_ids) ? req.body.service_ids : [],
      authenticatedUserId: req.authUser?.id || null,
      callbackRequestId: req.body?.callback_request_id || null,
      desiredDatetimeText: req.body?.desired_datetime_text || null,
      appointmentDate: req.body?.appointment_date || null,
      appointmentTime: req.body?.appointment_time || null,
      locationPreference: req.body?.location_preference || null,
      notes: req.body?.notes || null
    });

   if (!appointment?.id) {
  return res.status(500).json({
    success: false,
    error: "Appointment request was not saved"
  });
}

res.status(201).json({
  success: true,
  appointment
});
  } catch (error) {
    return sendError(res, "APPOINTMENT ERROR", error);
  }
}
