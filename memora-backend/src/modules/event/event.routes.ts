import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import {
    createEvent,
    deleteEvent,
    getCalendarSyncSettings,
    getEvents,
    getUpcomingRecommendations,
    syncCalendarEvents,
    updateCalendarSyncSettings
} from "./event.controller.js";

const router=express.Router();

router.post("/",authMiddleware,createEvent);
router.get("/",authMiddleware,getEvents);
router.get("/recommendations",authMiddleware,getUpcomingRecommendations);
router.get("/sync-settings",authMiddleware,getCalendarSyncSettings);
router.put("/sync-settings",authMiddleware,updateCalendarSyncSettings);
router.post("/sync",authMiddleware,syncCalendarEvents);
router.delete("/:id",authMiddleware,deleteEvent);

export default router;
