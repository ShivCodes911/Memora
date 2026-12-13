import { z } from "zod";
import { eventCategory } from "../models/event.model.js";

export const createEventSchema=z.object({
    title:z.string({error:"Event title is required"})
        .trim()
        .min(1,{error:"Event title is required"})
        .max(200,{error:"Event title must be at most 200 characters"}),
    description:z.string({error:"Description must be text"})
        .trim()
        .max(2000,{error:"Description must be at most 2000 characters"})
        .default(""),
    eventDate:z.coerce.date({error:"Provide a valid event date"}),
    category:z.enum(eventCategory,{error:"Category must be one of: "+eventCategory.join(", ")})
        .default("other")
},{error:"Request body must be a JSON object"});

export const updateCalendarSyncSchema=z.object({
    calendarIcsUrl:z.string({error:"Calendar URL must be text"})
        .trim()
        .max(1000,{error:"Calendar URL is too long"})
        .optional(),
    syncFestivals:z.boolean({error:"syncFestivals must be true or false"})
        .optional()
},{error:"Request body must be a JSON object"});
