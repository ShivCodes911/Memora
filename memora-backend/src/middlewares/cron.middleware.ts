import type {Request,Response,NextFunction} from "express";
import crypto from "crypto";

// job endpoints: only the scheduler knows CRON_SECRET and sends it in x-cron-secret
export const cronMiddleware=(req:Request,res:Response,next:NextFunction)=>{
    const secret=process.env.CRON_SECRET;
    const sent=req.headers["x-cron-secret"];

    if(!secret || typeof sent!=="string"){
        return res.status(401).json({
            message:"Unauthorized"
        })
    };

    const sentBuffer=Buffer.from(sent);
    const secretBuffer=Buffer.from(secret);

    // timingSafeEqual: compare without leaking how many characters matched
    if(sentBuffer.length!==secretBuffer.length || !crypto.timingSafeEqual(sentBuffer,secretBuffer)){
        return res.status(401).json({
            message:"Unauthorized"
        })
    };

    next();
};
