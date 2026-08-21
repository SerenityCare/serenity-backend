import express from "express";
import { createAppointment, createCallback } from "../controllers/leads.controller.js";
import { optionalCareUser } from "../middleware/optional-care-user.js";

const router = express.Router();

router.post("/callback", optionalCareUser, createCallback);
router.post("/appointment", optionalCareUser, createAppointment);

export default router;
