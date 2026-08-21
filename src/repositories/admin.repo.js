import {
  selectRows,
  updateRows
} from "../config/db.js";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function normalizeLimit(value, fallback = DEFAULT_LIMIT) {
  const parsed = Number(value || fallback);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), MAX_LIMIT);
}

function normalizeOffset(value) {
  const parsed = Number(value || 0);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

function applyLimitOffset(rows = [], limit = DEFAULT_LIMIT, offset = 0) {
  return rows.slice(offset, offset + limit);
}

async function readView(viewName, {
  columns = "*",
  limit = DEFAULT_LIMIT,
  offset = 0,
  orderBy = null,
  ascending = false
} = {}) {
  const rows = await selectRows({
    table: viewName,
    columns,
    orderBy,
    ascending
  });

  const safeRows = Array.isArray(rows) ? rows : [];
  return applyLimitOffset(
    safeRows,
    normalizeLimit(limit),
    normalizeOffset(offset)
  );
}

export async function getAdminDashboardCounts() {
  const rows = await selectRows({
    table: "v_admin_dashboard_counts",
    columns: "*"
  });

  return rows?.[0] || {
    total_leads: 0,
    open_leads: 0,
    total_appointments: 0,
    open_appointments: 0,
    total_contact_messages: 0,
    unread_contact_messages: 0,
    total_conversations: 0,
    active_conversations: 0,
    active_blog_posts: 0,
    active_faqs: 0,
    active_pricing_rows: 0,
    active_services: 0
  };
}

export async function getAdminRecentLeads(options = {}) {
  return readView("v_admin_recent_leads", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}

export async function getAdminRecentAppointments(options = {}) {
  return readView("v_admin_recent_appointments", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}

export async function getAdminRecentContactMessages(options = {}) {
  return readView("v_admin_recent_contact_messages", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}

export async function getAdminRecentConversations(options = {}) {
  return readView("v_admin_recent_conversations", {
    ...options,
    orderBy: "last_message_at",
    ascending: false
  });
}

export async function getAdminConversationMessages(sessionId) {
  if (!sessionId) return [];

  const rows = await selectRows({
    table: "v_admin_conversation_messages",
    columns: "*",
    filters: {
      session_id: sessionId
    },
    orderBy: "created_at",
    ascending: true
  });

  return rows || [];
}

export async function getAdminServices(options = {}) {
  return readView("v_admin_services", {
    ...options,
    orderBy: "sort_order",
    ascending: true
  });
}

export async function getAdminServicePricing(options = {}) {
  return readView("v_admin_service_pricing", {
    ...options,
    orderBy: "sort_order",
    ascending: true
  });
}

export async function getAdminBlogPosts(options = {}) {
  return readView("v_admin_blog_posts", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}

export async function getAdminFaqs(options = {}) {
  return readView("v_admin_faqs", {
    ...options,
    orderBy: "sort_order",
    ascending: true
  });
}

export async function getAdminMonthlyRequestStats(options = {}) {
  return readView("v_admin_monthly_request_stats", {
    ...options,
    orderBy: "month_start",
    ascending: true
  });
}

export async function getAdminStatusBreakdown(options = {}) {
  return readView("v_admin_status_breakdown", options);
}

export async function getAdminActivityFeed(options = {}) {
  return readView("v_admin_activity_feed", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}

export async function updateLeadStatus(id, status) {
  const rows = await updateRows(
    "lead_requests",
    {
      status,
      updated_at: new Date().toISOString()
    },
    { id }
  );

  return rows?.[0] || null;
}

export async function updateCallbackStatus(id, status) {
  const rows = await updateRows(
    "callback_requests",
    { status, updated_at: new Date().toISOString() },
    { id }
  );
  return rows?.[0] || null;
}

export async function updateAppointmentStatus(id, status) {
  const rows = await updateRows(
    "appointment_requests",
    {
      status,
      updated_at: new Date().toISOString()
    },
    { id }
  );

  return rows?.[0] || null;
}

export async function updateContactStatus(id, status) {
  const rows = await updateRows(
    "contact_form_submissions",
    {
      status,
      updated_at: new Date().toISOString()
    },
    { id }
  );

  return rows?.[0] || null;
}

export async function updateConversationStatus(id, status) {
  const rows = await updateRows(
    "conversation_sessions",
    {
      status,
      updated_at: new Date().toISOString(),
      closed_at: status === "closed" ? new Date().toISOString() : null
    },
    { id }
  );

  return rows?.[0] || null;
}

export async function getAdminCallbacks(options = {}) {
  return readView("callback_requests", {
    ...options,
    orderBy: "created_at",
    ascending: false
  });
}
