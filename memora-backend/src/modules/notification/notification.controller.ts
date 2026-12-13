import type {Request,Response} from "express";
import pushSubscriptionModel from "../../models/pushSubscription.model.js";
import { subscribeSchema, unsubscribeSchema } from "../../validators/notification.validator.js";
import { sendPushToUser } from "../../utils/push.util.js";

// public key the browser needs to subscribe (it's public, safe to send)
export const getVapidPublicKey=async(_req:Request,res:Response)=>{
    const publicKey=process.env.VAPID_PUBLIC_KEY;

    if(!publicKey){
        console.error("getVapidPublicKey failed","VAPID_PUBLIC_KEY missing");
        return res.status(500).json({
            message:"Internal server error"
        })
    };

    return res.status(200).json({
        message:"Public key fetched",
        publicKey
    })
};

// saves this browser's push subscription for the logged in user
export const subscribe=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=subscribeSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        const {endpoint,keys}=parsed.data;

        // upsert by endpoint: if another account used this browser before, the device moves to this user
        await pushSubscriptionModel.findOneAndUpdate(
            {endpoint},
            {$set:{userId,keys}},
            {upsert:true,returnDocument:"after",runValidators:true}
        );

        return res.status(201).json({
            message:"Notifications enabled"
        })
    } catch (error) {
        console.error("subscribe failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// removes this browser (toggle off or logout)
export const unsubscribe=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=unsubscribeSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        // userId in the filter: you can only remove your own devices
        const result=await pushSubscriptionModel.deleteOne({endpoint:parsed.data.endpoint,userId});

        if(result.deletedCount===0){
            return res.status(404).json({
                message:"Subscription not found"
            })
        };

        return res.status(200).json({
            message:"Notifications disabled"
        })
    } catch (error) {
        console.error("unsubscribe failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// sends a test push to all of the user's devices
export const sendTestPush=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const sent=await sendPushToUser(userId,{
            title:"Memora notifications are on",
            body:"You'll get your reminders here, even when Memora is closed.",
            url:"/dashboard",
            tag:"memora-test"
        });

        if(sent===0){
            return res.status(404).json({
                message:"No device has notifications turned on"
            })
        };

        return res.status(200).json({
            message:`Test notification sent to ${sent} device(s)`
        })
    } catch (error) {
        console.error("sendTestPush failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
