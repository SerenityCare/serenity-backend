import * as adminRepo from "../repositories/admin.repo.js";

function getPaging(req) {
  return {
    limit: req.query.limit || 25,
    offset: req.query.offset || 0
  };
}

function sendOk(res, data = {}) {
  res.json({
    success: true,
    ...data
  });
}

function sendError(res, error, fallbackMessage = "Admin request failed.") {
  console.error("[ADMIN ERROR]", error);
  res.status(500).json({
    success: false,
    error: fallbackMessage
  });
}

export async function getDashboard(req, res) {
  try {
    const [
      counts,
      recentLeads,
      recentAppointments,
      recentContacts,
      recentConversations,
      activityFeed,
      monthlyStats,
      statusBreakdown
    ] = await Promise.all([
      adminRepo.getAdminDashboardCounts(),
      adminRepo.getAdminRecentLeads({ limit: 8 }),
      adminRepo.getAdminRecentAppointments({ limit: 8 }),
      adminRepo.getAdminRecentContactMessages({ limit: 8 }),
      adminRepo.getAdminRecentConversations({ limit: 8 }),
      adminRepo.getAdminActivityFeed({ limit: 12 }),
      adminRepo.getAdminMonthlyRequestStats({ limit: 12 }),
      adminRepo.getAdminStatusBreakdown({ limit: 100 })
    ]);

    sendOk(res, {
      dashboard: {
        counts,
        recentLeads,
        recentAppointments,
        recentContacts,
        recentConversations,
        activityFeed,
        monthlyStats,
        statusBreakdown
      }
    });
  } catch (error) {
    sendError(res, error, "Failed to load admin dashboard.");
  }
}

export async function getLeads(req, res) {
  try {
    const rows = await adminRepo.getAdminRecentLeads(getPaging(req));
    sendOk(res, { leads: rows });
  } catch (error) {
    sendError(res, error, "Failed to load leads.");
  }
}

export async function getCallbacks(req, res) {
  try {
    const rows = await adminRepo.getAdminCallbacks(getPaging(req));
    sendOk(res, { callbacks: rows });
  } catch (error) {
    sendError(res, error, "Failed to load callback requests.");
  }
}

export async function getAppointments(req, res) {
  try {
    const rows = await adminRepo.getAdminRecentAppointments(getPaging(req));
    sendOk(res, { appointments: rows });
  } catch (error) {
    sendError(res, error, "Failed to load appointments.");
  }
}

export async function getContactMessages(req, res) {
  try {
    const rows = await adminRepo.getAdminRecentContactMessages(getPaging(req));
    sendOk(res, { contactMessages: rows });
  } catch (error) {
    sendError(res, error, "Failed to load contact messages.");
  }
}

export async function getConversations(req, res) {
  try {
    const rows = await adminRepo.getAdminRecentConversations(getPaging(req));
    sendOk(res, { conversations: rows });
  } catch (error) {
    sendError(res, error, "Failed to load conversations.");
  }
}

export async function getConversationMessages(req, res) {
  try {
    const rows = await adminRepo.getAdminConversationMessages(req.params.sessionId);
    sendOk(res, { messages: rows });
  } catch (error) {
    sendError(res, error, "Failed to load conversation messages.");
  }
}

export async function getServices(req, res) {
  try {
    const rows = await adminRepo.getAdminServices(getPaging(req));
    sendOk(res, { services: rows });
  } catch (error) {
    sendError(res, error, "Failed to load services.");
  }
}

export async function getPricing(req, res) {
  try {
    const rows = await adminRepo.getAdminServicePricing(getPaging(req));
    sendOk(res, { pricing: rows });
  } catch (error) {
    sendError(res, error, "Failed to load pricing.");
  }
}

export async function getBlogPosts(req, res) {
  try {
    const rows = await adminRepo.getAdminBlogPosts(getPaging(req));
    sendOk(res, { blogPosts: rows });
  } catch (error) {
    sendError(res, error, "Failed to load blog posts.");
  }
}

export async function getFaqs(req, res) {
  try {
    const rows = await adminRepo.getAdminFaqs(getPaging(req));
    sendOk(res, { faqs: rows });
  } catch (error) {
    sendError(res, error, "Failed to load FAQs.");
  }
}

export async function patchLeadStatus(req, res) {
  try {
    const row = await adminRepo.updateLeadStatus(req.params.id, req.body.status);
    sendOk(res, { lead: row });
  } catch (error) {
    sendError(res, error, "Failed to update lead status.");
  }
}

export async function patchAppointmentStatus(req, res) {
  try {
    const row = await adminRepo.updateAppointmentStatus(req.params.id, req.body.status);
    sendOk(res, { appointment: row });
  } catch (error) {
    sendError(res, error, "Failed to update appointment status.");
  }
}

export async function patchCallbackStatus(req, res) {
  try {
    const row = await adminRepo.updateCallbackStatus(req.params.id, req.body.status);
    sendOk(res, { callback: row });
  } catch (error) {
    sendError(res, error, "Failed to update callback status.");
  }
}

export async function patchContactStatus(req, res) {
  try {
    const row = await adminRepo.updateContactStatus(req.params.id, req.body.status);
    sendOk(res, { contactMessage: row });
  } catch (error) {
    sendError(res, error, "Failed to update contact message status.");
  }
}

export async function patchConversationStatus(req, res) {
  try {
    const row = await adminRepo.updateConversationStatus(req.params.id, req.body.status);
    sendOk(res, { conversation: row });
  } catch (error) {
    sendError(res, error, "Failed to update conversation status.");
  }
}

export async function createAccount(req, res) {
  try {
    const accountAdmin = await import("../services/account-admin.service.js");
    const account = await accountAdmin.createAccount(req.careAdmin.client, req.body);
    res.status(201).json({ success: true, account });
  } catch (error) {
    console.error("[ACCOUNT CREATE ERROR]", error);
    res.status(error?.status || 500).json({ success: false, error: error?.message || "Account creation failed." });
  }
}

export async function getAccounts(req, res) {
  try {
    const accountAdmin = await import("../services/account-admin.service.js");
    const accounts = await accountAdmin.accountsDirectory(req.careAdmin.user.id, req.query);
    res.json({ success: true, accounts });
  } catch (error) {
    console.error("[ACCOUNT LIST ERROR]", error);
    res.status(error?.status || 500).json({ success: false, error: error?.message || "Accounts could not be loaded." });
  }
}

export async function getAccount(req, res) {
  try {
    const accountAdmin = await import("../services/account-admin.service.js");
    const account = await accountAdmin.accountDetails(req.params.id);
    res.json({ success: true, account });
  } catch (error) {
    console.error("[ACCOUNT READ ERROR]", error);
    res.status(error?.status || 500).json({ success: false, error: error?.message || "Account could not be loaded." });
  }
}

export async function patchAccount(req, res) {
  try {
    const accountAdmin = await import("../services/account-admin.service.js");
    const account = await accountAdmin.updateAccount(req.careAdmin.client, req.params.id, req.body);
    res.json({ success: true, account });
  } catch (error) {
    console.error("[ACCOUNT UPDATE ERROR]", error);
    res.status(error?.status || 500).json({ success: false, error: error?.message || "Account update failed." });
  }
}

export async function sendPatientPortalEmail(req, res) {
  try {
    const patientPortal = await import("../services/patient-portal.service.js");
    const result = await patientPortal.sendPatientPortalEmail(req.careAdmin.user.id, req.params.id);
    res.json({ success: true, portal: result });
  } catch (error) {
    console.error("[PATIENT PORTAL EMAIL ERROR]", error);
    res.status(error?.status || 500).json({ success: false, error: error?.message || "Patient portal email could not be sent." });
  }
}
