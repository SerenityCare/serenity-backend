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
  sendPatientPortalEmail
} from "../controllers/admin.controller.js";
import { requirePatientPortalManagement, requireUserManagement } from "../middleware/care-admin-auth.js";

const router = express.Router();

router.post("/accounts", requireUserManagement, createAccount);
router.get("/accounts", requireUserManagement, getAccounts);
router.get("/accounts/:id", requireUserManagement, getAccount);
router.patch("/accounts/:id", requireUserManagement, patchAccount);
router.post("/patients/:id/portal-email", requirePatientPortalManagement, sendPatientPortalEmail);

router.get("/dashboard", getDashboard);

router.get("/leads", getLeads);
router.patch("/leads/:id/status", patchLeadStatus);
router.get("/callbacks", getCallbacks);
router.patch("/callbacks/:id/status", patchCallbackStatus);

router.get("/appointments", getAppointments);
router.patch("/appointments/:id/status", patchAppointmentStatus);

router.get("/contacts", getContactMessages);
router.patch("/contacts/:id/status", patchContactStatus);

router.get("/conversations", getConversations);
router.get("/conversations/:sessionId/messages", getConversationMessages);
router.patch("/conversations/:id/status", patchConversationStatus);

router.get("/services", getServices);
router.get("/pricing", getPricing);
router.get("/blog-posts", getBlogPosts);
router.get("/faqs", getFaqs);

export default router;
