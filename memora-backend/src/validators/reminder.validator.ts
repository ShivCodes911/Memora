import { z } from "zod";
import mongoose from "mongoose";

export const createReminderSchema=z.object({
    contentId:z.string({error:"Enter valid Content ID"})
        .refine((id)=>mongoose.isValidObjectId(id),{error:"Enter valid Content ID"}),
    days:z.number({error:"Days must be a number"})
        .int({error:"Days must be a whole number"})
        .min(1,{error:"Days must be at least 1"})
        .max(365,{error:"Days must be at most 365"}),
    note:z.string({error:"Note must be text"})
        .trim()
        .max(200,{error:"Note must be at most 200 characters"})
        .default("")
},{error:"Request body must be a JSON object"});
