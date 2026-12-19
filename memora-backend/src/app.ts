 import express from "express";
 import cors from "cors";

 import authRouter from "./modules/auth/auth.routes.js"
 import contentRouter from "./modules/content/content.routes.js"
 import collectionRouter from  "./modules/collection/collection.routes.js"
 import notificationRouter from "./modules/notification/notification.routes.js"
 import reminderRouter from "./modules/reminder/reminder.routes.js"
 import jobRouter from "./modules/job/job.routes.js"
 import trendingRouter from "./modules/trending/trending.routes.js"
 import chatRouter from "./modules/chat/chat.routes.js"
 import eventRouter from "./modules/event/event.routes.js"
 const app = express();

 app.use(express.json());
 app.use(cors());

 app.use("/api/v1/auth",authRouter);
 app.use("/api/v1/content",contentRouter);
 app.use("/api/v1/collections",collectionRouter);
 app.use("/api/v1/notifications",notificationRouter);
 app.use("/api/v1/reminders",reminderRouter);
 app.use("/api/v1/jobs",jobRouter);
 app.use("/api/v1/trending",trendingRouter);
 app.use("/api/v1/chat",chatRouter);

 // lightweight ping for uptime monitor (keeps render free tier awake)
 app.get("/health",(_req,res)=>{
     res.status(200).json({
         status:"ok"
     });
 });
 app.use("/api/v1/events",eventRouter);

 export default app;

