import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { getVapidPublicKey, sendTestPush, subscribe, unsubscribe } from "./notification.controller.js";

const router=express.Router();

router.get("/vapid-public-key",getVapidPublicKey);
router.post("/subscribe",authMiddleware,subscribe);
router.delete("/unsubscribe",authMiddleware,unsubscribe);
router.post("/test",authMiddleware,sendTestPush);

export default router;
