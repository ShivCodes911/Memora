import { z } from "zod";
import mongoose from "mongoose";

const objectId=(label:string)=>z.string({error:`Enter valid ${label}`})
    .refine((id)=>mongoose.isValidObjectId(id),{error:`Enter valid ${label}`});

// the browser sends only the new message; the history lives in MongoDB
export const sendMessageSchema=z.object({
    message:z.string({error:"Message is required"})
        .trim()
        .min(1,{error:"Message is required"})
        .max(4000,{error:"Message must be at most 4000 characters"}),
    conversationId:objectId("Conversation ID").optional(),
    contentId:objectId("Content ID").optional()
},{error:"Request body must be a JSON object"});
