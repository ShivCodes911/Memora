import type {Request,Response} from "express";
import mongoose from "mongoose";
import reminderModel from "../../models/reminder.model.js";
import contentModel from "../../models/content.model.js";
import userModel from "../../models/user.model.js";
import pushSubscriptionModel from "../../models/pushSubscription.model.js";
import { sendPushToUser, type pushPayload } from "../../utils/push.util.js";

interface dueReminder {
    contentId:mongoose.Types.ObjectId;
    days:number;
    note:string;
}

// one notification for all of a user's reminders that day
function buildReminderPayload(items:dueReminder[],titleById:Map<string,string>,day:string):pushPayload{
    // same tag all day → a later push replaces this one instead of stacking
    const tag=`memora-reminders-${day}`;
    const first=items[0];

    if(items.length===1 && first){
        const title=titleById.get(String(first.contentId)) ?? "your saved note";
        return {
            title:`Memory Reminder: ${title}`,
            body:first.note || `You asked to revisit this ${first.days} day${first.days===1 ? "" : "s"} ago.`,
            url:"/dashboard",
            tag
        };
    };

    const titles=items.map((item)=>titleById.get(String(item.contentId)) ?? "Untitled");
    const shown=titles.slice(0,3).join(", ");
    const extra=titles.length-3;

    return {
        title:`You have ${items.length} Memora reminders today`,
        body:extra>0 ? `${shown} +${extra} more` : shown,
        url:"/dashboard",
        tag
    };
}

// daily 12:00 PM IST: sends every due reminder, one notification per user
export const runReminderJob=async(_req:Request,res:Response)=>{
    try {
        const now=new Date();
        const due=await reminderModel.find({status:"pending",remindAt:{$lte:now}});

        if(due.length===0){
            return res.status(200).json({
                message:"No reminders due",
                users:0,
                reminders:0
            })
        };

        // all note titles in one query
        const contents=await contentModel.find({_id:{$in:due.map((reminder)=>reminder.contentId)}}).select("title");
        const titleById=new Map(contents.map((content)=>[String(content._id),content.title]));

        // group by user, so each user gets at most one notification
        const byUser=new Map<string,typeof due>();
        for(const reminder of due){
            const key=String(reminder.userId);
            const list=byUser.get(key) ?? [];
            list.push(reminder);
            byUser.set(key,list);
        }

        const day=now.toISOString().slice(0,10);
        let notifiedUsers=0;

        for(const [userId,reminders] of byUser){
            // note deleted after the reminder was set → nothing to remind about
            const items=reminders.filter((reminder)=>titleById.has(String(reminder.contentId)));

            if(items.length>0){
                const sent=await sendPushToUser(userId,buildReminderPayload(items,titleById,day));
                if(sent>0) notifiedUsers++;
            };

            // mark done right away, so a crash later in the loop can't send these twice
            await reminderModel.updateMany(
                {_id:{$in:reminders.map((reminder)=>reminder._id)}},
                {$set:{status:"sent",sentAt:now}}
            );
        }

        return res.status(200).json({
            message:"Reminder job finished",
            users:byUser.size,
            notifiedUsers,
            reminders:due.length
        })
    } catch (error) {
        console.error("runReminderJob failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// Saturday 10:00 AM IST: nudges users who haven't opened Memora for 3+ days
export const runInactivityJob=async(_req:Request,res:Response)=>{
    try {
        const day=24*60*60*1000;
        const inactiveSince=new Date(Date.now()-3*day);
        // at most one nudge a week, even if the job runs twice
        const notifiedBefore=new Date(Date.now()-6*day);

        // only users who turned notifications on somewhere
        const subscribedUserIds=await pushSubscriptionModel.distinct("userId");

        const users=await userModel.find({
            _id:{$in:subscribedUserIds},
            lastActiveAt:{$lte:inactiveSince},
            $or:[{lastInactivityNotifiedAt:null},{lastInactivityNotifiedAt:{$lte:notifiedBefore}}]
        }).select("_id");

        let notifiedUsers=0;

        for(const user of users){
            const sent=await sendPushToUser(String(user._id),{
                title:"Your Memora vault is waiting for you",
                body:"It's been a few days. Take a moment this Saturday to revisit your saved links and notes.",
                url:"/dashboard",
                tag:"memora-saturday-nudge"
            });
            if(sent>0) notifiedUsers++;

            await userModel.updateOne({_id:user._id},{$set:{lastInactivityNotifiedAt:new Date()}});
        }

        return res.status(200).json({
            message:"Inactivity job finished",
            checked:users.length,
            notifiedUsers
        })
    } catch (error) {
        console.error("runInactivityJob failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
