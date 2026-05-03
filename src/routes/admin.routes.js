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
  getPricing,
  getServices,
  patchAppointmentStatus,
  patchContactStatus,
  patchConversationStatus,
  patchLeadStatus
} from "../controllers/admin.controller.js";

const router = express.Router();

router.get("/dashboard", getDashboard);

router.get("/leads", getLeads);
router.patch("/leads/:id/status", patchLeadStatus);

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