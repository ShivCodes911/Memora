import express from "express";
import { cronMiddleware } from "../../middlewares/cron.middleware.js";
import { runInactivityJob, runReminderJob } from "./job.controller.js";

const router=express.Router();

router.post("/reminders",cronMiddleware,runReminderJob);
router.post("/inactivity",cronMiddleware,runInactivityJob);

export default router;
