import express from "express";

import {
  getAppointments,
  getBlogPosts,
  getContactMessages,
  getConversationMessages,
  getConversations,
  getDashboard,
  getFaqs,
  getLeads,
  getCallbacks,
  getPricing,
  getServices,
  patchAppointmentStatus,
  patchContactStatus,
  patchConversationStatus,
  patchLeadStatus,
  patchCallbackStatus,
  createAccount,
  getAccounts,
  getAccount,
  patchAccount,
  sendPatientPortalEmail,
  loginAdmin,
  getAdminSession,
  getControlCenter,
  getOperationsCatalog,
  getOperationRows,
  createOperationRow,
  updateOperationRow,
  runOperationAction,
  getAccountOptions
} from "../controllers/admin.controller.js";
import {
  requireAdminSession,
  requirePatientPortalManagement,
  requirePermissions,
  requireUserManagement
} from "../middleware/care-admin-auth.js";

const router = express.Router();

router.post("/auth/login", loginAdmin);

router.use(requireAdminSession);

router.get("/session", getAdminSession);
router.get("/control-center", getControlCenter);
router.get("/operations/catalog", getOperationsCatalog);
router.get("/operations/:resource", getOperationRows);
router.post("/operations/:resource", createOperationRow);
router.patch("/operations/:resource/:key", updateOperationRow);
router.post("/operations/:resource/:key/actions/:action", runOperationAction);

router.post("/accounts", requireUserManagement, createAccount);
router.get("/accounts", requireUserManagement, getAccounts);
router.get("/accounts/options", requireUserManagement, getAccountOptions);
router.get("/accounts/:id", requireUserManagement, getAccount);
router.patch("/accounts/:id", requireUserManagement, patchAccount);
router.post("/patients/:id/portal-email", requirePatientPortalManagement, sendPatientPortalEmail);

router.get("/dashboard", requirePermissions(["dashboard.read", "reports.read"]), getDashboard);

router.get("/leads", requirePermissions(["dashboard.read", "clients.manage"]), getLeads);
router.patch("/leads/:id/status", requirePermissions(["clients.manage", "schedules.manage"]), patchLeadStatus);
router.get("/callbacks", requirePermissions(["dashboard.read", "clients.manage", "schedules.read_all"]), getCallbacks);
router.patch("/callbacks/:id/status", requirePermissions(["clients.manage", "schedules.manage"]), patchCallbackStatus);

router.get("/appointments", requirePermissions(["dashboard.read", "schedules.read_all", "schedules.manage"]), getAppointments);
router.patch("/appointments/:id/status", requirePermissions(["schedules.manage"]), patchAppointmentStatus);

router.get("/contacts", requirePermissions(["dashboard.read", "clients.manage"]), getContactMessages);
router.patch("/contacts/:id/status", requirePermissions(["clients.manage"]), patchContactStatus);

router.get("/conversations", requirePermissions(["dashboard.read", "clients.manage"]), getConversations);
router.get("/conversations/:sessionId/messages", requirePermissions(["dashboard.read", "clients.manage"]), getConversationMessages);
router.patch("/conversations/:id/status", requirePermissions(["clients.manage"]), patchConversationStatus);

router.get("/services", requirePermissions(["dashboard.read", "settings.manage"]), getServices);
router.get("/pricing", requirePermissions(["dashboard.read", "settings.manage", "billing.manage"]), getPricing);
router.get("/blog-posts", requirePermissions(["dashboard.read", "settings.manage"]), getBlogPosts);
router.get("/faqs", requirePermissions(["dashboard.read", "settings.manage"]), getFaqs);

export default router;
