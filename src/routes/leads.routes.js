import express from "express";
import { createAppointment, createLead } from "../controllers/leads.controller.js";

const router = express.Router();

router.post("/lead", createLead);
router.post("/appointment", createAppointment);

export default router;