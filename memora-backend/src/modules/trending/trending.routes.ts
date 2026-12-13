import express from "express";
import { getTrending } from "./trending.controller.js";

const router=express.Router();

// public: only public DEV.to posts, no user data
router.get("/",getTrending);

export default router;
