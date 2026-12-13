import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { deleteConversation, getConversation, getConversations, sendMessage } from "./chat.controller.js";

const router=express.Router();

router.get("/",authMiddleware,getConversations);
router.post("/",authMiddleware,sendMessage);
router.get("/:id",authMiddleware,getConversation);
router.delete("/:id",authMiddleware,deleteConversation);

export default router;
