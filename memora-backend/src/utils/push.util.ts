// web-push v4 is ESM with named exports only (no default export)
import { sendNotification, WebPushError } from "web-push";
import pushSubscriptionModel from "../models/pushSubscription.model.js";

export interface pushPayload {
    title:string;
    body:string;
    url:string;
    tag?:string;
}

// sends one notification to every device of this user, returns how many got it
export async function sendPushToUser(userId:string,payload:pushPayload):Promise<number>{
    // read here, not at the top: imports run before dotenv.config() in server.ts
    const publicKey=process.env.VAPID_PUBLIC_KEY;
    const privateKey=process.env.VAPID_PRIVATE_KEY;
    const subject=process.env.VAPID_SUBJECT;

    if(!publicKey || !privateKey || !subject){
        throw new Error("VAPID keys missing in .env");
    };

    const subscriptions=await pushSubscriptionModel.find({userId});
    let sent=0;

    for(const subscription of subscriptions){
        try {
            await sendNotification(
                {
                    endpoint:subscription.endpoint,
                    keys:{p256dh:subscription.keys.p256dh,auth:subscription.keys.auth}
                },
                JSON.stringify(payload),
                {vapidDetails:{subject,publicKey,privateKey},TTL:60*60*24}
            );
            sent++;
        } catch (error) {
            // 404/410 = user blocked notifications or cleared site data, this device is gone for good
            if(error instanceof WebPushError && (error.statusCode===404 || error.statusCode===410)){
                await pushSubscriptionModel.deleteOne({_id:subscription._id});
            } else {
                // one broken device must not stop the others
                console.error("sendPushToUser failed",error);
            }
        }
    }

    return sent;
}
