import { z } from "zod";

// the server POSTs to this url, so only real browser push services are allowed (blocks SSRF)
const isPushService=(value:string)=>{
    try {
        const host=new URL(value).hostname;
        return host==="fcm.googleapis.com"
            || host==="updates.push.services.mozilla.com"
            || host==="web.push.apple.com"
            || host.endsWith(".notify.windows.com");
    } catch {
        return false;
    }
};

const endpoint=z.string({error:"Endpoint is required"})
    .max(1000,{error:"Endpoint is too long"})
    .refine((value)=>value.startsWith("https://") && isPushService(value),{error:"Invalid push endpoint"});

// same shape as the browser's subscription.toJSON()
export const subscribeSchema=z.object({
    endpoint,
    keys:z.object({
        p256dh:z.string().min(1).max(200),
        auth:z.string().min(1).max(100)
    },{error:"Push keys are required"})
},{error:"Request body must be a JSON object"});

export const unsubscribeSchema=z.object({
    endpoint
},{error:"Request body must be a JSON object"});
