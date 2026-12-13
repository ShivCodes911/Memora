import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { createReminder, deleteReminder, getReminders } from "./reminder.controller.js";

const router=express.Router();

router.get("/",authMiddleware,getReminders);
router.post("/",authMiddleware,createReminder);
router.delete("/:id",authMiddleware,deleteReminder);

export default router;
