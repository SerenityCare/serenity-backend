import nodemailer from "nodemailer";
import twilio from "twilio";

const NOTIFY_EMAIL_TO =
  process.env.NOTIFY_EMAIL_TO || "info@serenitycareservice.org";

const WHATSAPP_NOTIFY_TO =
  process.env.WHATSAPP_NOTIFY_TO || "whatsapp:+18328608264";

function clean(value) {
  const next = String(value ?? "").trim();
  return next || "Not provided";
}

function linesToText(lines = []) {
  return lines.filter(Boolean).join("\n");
}

function linesToHtml(lines = []) {
  return lines
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 8px 0;">${escapeHtml(line)}</p>`)
    .join("");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getMailer() {
  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS
  ) {
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || "true") === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function getTwilioClient() {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    return null;
  }

  return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
}

export function formatLeadNotification(lead = {}) {
  const title = "New Callback Request";

  const lines = [
    `Type: ${title}`,
    `Name: ${clean(lead.full_name)}`,
    `Phone: ${clean(lead.phone)}`,
    `Email: ${clean(lead.email)}`,
    `Preferred contact method: ${clean(lead.preferred_contact_method)}`,
    `Preferred contact time: ${clean(lead.preferred_contact_time)}`,
    `Service interest: ${clean(lead.service_interest)}`,
    `County: ${clean(lead.county)}`,
    `Message: ${clean(lead.message)}`,
    `Status: ${clean(lead.status)}`,
    `Submitted at: ${clean(lead.created_at)}`
  ];

  return {
    subject: `Serenity Care Service - ${title}`,
    text: linesToText(lines),
    html: linesToHtml(lines)
  };
}

export function formatAppointmentNotification(appointment = {}) {
  const title = "New Appointment Request";

  const lines = [
    `Type: ${title}`,
    `Name: ${clean(appointment.full_name)}`,
    `Phone: ${clean(appointment.phone)}`,
    `Email: ${clean(appointment.email)}`,
    `Desired service: ${clean(appointment.desired_service)}`,
    `Preferred date/time: ${clean(appointment.desired_datetime_text)}`,
    `Location preference: ${clean(appointment.location_preference)}`,
    `Notes: ${clean(appointment.notes)}`,
    `Status: ${clean(appointment.status)}`,
    `Submitted at: ${clean(appointment.created_at)}`
  ];

  return {
    subject: `Serenity Care Service - ${title}`,
    text: linesToText(lines),
    html: linesToHtml(lines)
  };
}

export function formatContactNotification(submission = {}) {
  const title = "New Contact Form Message";

  const lines = [
    `Type: ${title}`,
    `Name: ${clean(submission.full_name)}`,
    `First name: ${clean(submission.first_name)}`,
    `Last name: ${clean(submission.last_name)}`,
    `Email: ${clean(submission.email)}`,
    `Subject: ${clean(submission.subject)}`,
    `Message: ${clean(submission.message)}`,
    `Status: ${clean(submission.status)}`,
    `Submitted at: ${clean(submission.created_at)}`
  ];

  return {
    subject: `Serenity Care Service - ${title}`,
    text: linesToText(lines),
    html: linesToHtml(lines)
  };
}

export async function sendRequestNotifications(notification) {
  const jobs = [];

  const mailer = getMailer();
  if (mailer) {
    jobs.push(
      mailer.sendMail({
        from: `"Serenity Website" <${process.env.SMTP_USER}>`,
        to: NOTIFY_EMAIL_TO,
        subject: notification.subject,
        text: notification.text,
        html: notification.html
      })
    );
  } else {
    console.warn("[notification] SMTP env missing. Email notification skipped.");
  }

  const client = getTwilioClient();
  if (client && process.env.TWILIO_WHATSAPP_FROM) {
    jobs.push(
      client.messages.create({
        from: process.env.TWILIO_WHATSAPP_FROM,
        to: WHATSAPP_NOTIFY_TO,
        body: notification.text
      })
    );
  } else {
    console.warn("[notification] Twilio env missing. WhatsApp notification skipped.");
  }

  const results = await Promise.allSettled(jobs);

  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[notification] Failed:", result.reason?.message || result.reason);
    }
  }

  return results;
}