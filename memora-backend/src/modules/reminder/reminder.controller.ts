import type {Request,Response} from "express";
import mongoose from "mongoose";
import reminderModel from "../../models/reminder.model.js";
import contentModel from "../../models/content.model.js";
import { createReminderSchema } from "../../validators/reminder.validator.js";
import { noonIstAfterDays } from "../../utils/istTime.util.js";

// sets (or replaces) the reminder on one note
export const createReminder=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=createReminderSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        const {contentId,days,note}=parsed.data;

        // only on your own notes
        const contentExists=await contentModel.exists({_id:contentId,userId});

        if(!contentExists){
            return res.status(404).json({
                message:"content not found"
            })
        };

        // one pending reminder per note: setting it again replaces the old one
        const reminder=await reminderModel.findOneAndUpdate(
            {userId,contentId,status:"pending"},
            {$set:{remindAt:noonIstAfterDays(days),days,note}},
            {upsert:true,returnDocument:"after",runValidators:true}
        );

        return res.status(201).json({
            message:"Reminder set",
            reminder
        })
    } catch (error) {
        // two clicks at the same moment → the unique index stops a duplicate
        if(error instanceof mongoose.mongo.MongoServerError && error.code===11000){
            return res.status(409).json({
                message:"This note already has a reminder"
            })
        };
        console.error("createReminder failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// the user's upcoming reminders (for the badges on cards)
export const getReminders=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const reminders=await reminderModel.find({userId,status:"pending"})
            .select("contentId remindAt days note")
            .sort({remindAt:1});

        return res.status(200).json({
            message:"Reminders fetched",
            reminders
        })
    } catch (error) {
        console.error("getReminders failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// removes a reminder that hasn't fired yet
export const deleteReminder=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;
        const id=req.params.id;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        if(!id || !mongoose.isValidObjectId(id)){
            return res.status(400).json({
                message:"Provide valid Reminder ID"
            })
        };

        const result=await reminderModel.deleteOne({_id:id,userId,status:"pending"});

        if(result.deletedCount===0){
            return res.status(404).json({
                message:"reminder not found"
            })
        };

        return res.status(200).json({
            message:"Reminder removed"
        })
    } catch (error) {
        console.error("deleteReminder failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
