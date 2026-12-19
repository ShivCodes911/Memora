import type {Request,Response} from "express";
import mongoose from "mongoose";
import eventModel from "../../models/event.model.js";
import contentModel from "../../models/content.model.js";
import userModel from "../../models/user.model.js";
import collectionModel from "../../models/collection.model.js";
import { createEventSchema, updateCalendarSyncSchema } from "../../validators/event.validator.js";
import { buildEmbeddingText, cosineSimilarity, generateEmbedding } from "../../utils/embedding.util.js";
import {
    INDIA_FESTIVAL_ICS_URL,
    isSafeIcsUrl,
    parseIcsUpcomingEvents
} from "../../utils/icsParser.util.js";
import { safeFetch, isPublicUrl } from "../../utils/safeUrl.util.js";

const CATEGORY_KEYWORDS:Record<string,string[]>={
    birthday:["birthday","cake","gift","present","decor","decoration","party","surprise","bake","recipe"],
    festival:["festival","celebration","sweets","mithai","recipe","cake","bake","xmas","decor","decorations","lights","outfit","ethnic","gift","wishes","party"],
    exam:["exam","test","viva","quiz","notes","syllabus","pyq","revision","lecture","pdf","tutorial","dbms","os","algo"],
    travel:["travel","trip","hotel","flight","itinerary","packing","visa","guide","vacation"],
    work:["interview","resume","project","meeting","deadline","slides","presentation","dsa","system design"],
    shopping:["buy","wishlist","product","review","price","deal","gift","outfit"],
    other:[]
};

const OCCASION_REGEX=/\b(christmas|xmas|diwali|deepavali|holi|eid|bakrid|ramzan|ramadan|navratri|dussehra|durga|ganesh|rakhi|rakshabandhan|onam|pongal|makar sankranti|lohri|halloween|valentine|thanksgiving|easter|new year)\b/g;

function hasConflictingOccasion(eventText:string,itemText:string):boolean{
    const itemMatches=itemText.toLowerCase().match(OCCASION_REGEX);
    if(!itemMatches || itemMatches.length===0) return false;

    const evtMatches=new Set(eventText.toLowerCase().match(OCCASION_REGEX) ?? []);
    return !itemMatches.some((occasion)=>evtMatches.has(occasion));
};

const GENERIC_EVENT_WORDS=new Set(["eve","day","days","happy","the","and","for","with","holiday","festival"]);

function hasWholeTerm(haystack:string,words:Set<string>,term:string):boolean{
    if(term.includes(" ")){
        return new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\b`,"i").test(haystack);
    };
    return words.has(term);
};

function computeKeywordBonus(eventTitle:string,eventCategory:string,itemText:string):{bonus:number;titleHits:number}{
    const haystack=itemText.toLowerCase();
    const haystackWords=new Set(haystack.split(/[^a-z0-9]+/).filter(Boolean));
    const titleWords=eventTitle
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w)=>w.length>=3 && !GENERIC_EVENT_WORDS.has(w));

    let titleHits=0;
    for(const word of new Set(titleWords)){
        if(hasWholeTerm(haystack,haystackWords,word)){
            titleHits++;
        };
    };

    const categoryWords=CATEGORY_KEYWORDS[eventCategory] ?? [];
    let categoryHits=0;
    for(const term of new Set(categoryWords)){
        if(!titleWords.includes(term) && hasWholeTerm(haystack,haystackWords,term)){
            categoryHits++;
        };
    };

    const bonus=Math.min(0.28,titleHits*0.14+categoryHits*0.06);
    return {bonus,titleHits};
};

// create a new upcoming event and precompute its ML embedding
export const createEvent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=createEventSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        const {title,description,eventDate,category}=parsed.data;

        let embedding:number[]=[];
        try {
            const textToEmbed=buildEmbeddingText(`${title} (${category})`,description);
            embedding=await generateEmbedding(textToEmbed);
        } catch (embErr) {
            console.error("createEvent embedding failed",embErr);
        };

        const event=await eventModel.create({
            title,
            description,
            eventDate,
            category,
            embedding,
            userId
        });

        return res.status(201).json({
            message:"Event created successfully",
            event:{
                _id:event._id,
                title:event.title,
                description:event.description,
                eventDate:event.eventDate,
                category:event.category
            }
        });
    } catch (error) {
        console.error("createEvent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// list all events belonging to the signed-in user
export const getEvents=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const events=await eventModel.find({userId}).sort({eventDate:1});

        return res.status(200).json({
            message:"Events fetched successfully",
            events
        });
    } catch (error) {
        console.error("getEvents failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// delete an event owned by the signed-in user
export const deleteEvent=async(req:Request,res:Response)=>{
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
                message:"Provide valid Event ID"
            })
        };

        const result=await eventModel.deleteOne({_id:id,userId});

        if(result.deletedCount===0){
            return res.status(404).json({
                message:"Event not found"
            })
        };

        return res.status(200).json({
            message:"Event deleted successfully"
        });
    } catch (error) {
        console.error("deleteEvent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// suggest saved bookmarks relevant to events happening in the next N days (default 15)
export const getUpcomingRecommendations=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        let days=15;
        if(req.query.days!==undefined){
            if(typeof req.query.days!=="string"){
                return res.status(400).json({
                    message:"days must be a number between 1 and 30"
                })
            };
            const parsedDays=Number(req.query.days);
            if(!Number.isInteger(parsedDays) || parsedDays<1 || parsedDays>30){
                return res.status(400).json({
                    message:"days must be an integer between 1 and 30"
                })
            };
            days=parsedDays;
        };

        const start=new Date();
        start.setHours(0,0,0,0);
        const end=new Date(start);
        end.setDate(end.getDate()+days);
        end.setHours(23,59,59,999);

        const upcomingEvents=await eventModel
            .find({userId,eventDate:{$gte:start,$lte:end}})
            .select("title description eventDate category embedding")
            .sort({eventDate:1});

        if(upcomingEvents.length===0){
            return res.status(200).json({
                message:"No upcoming events in this window",
                days,
                recommendations:[]
            });
        };

        const [userItems,userCollections]=await Promise.all([
            contentModel
                .find({userId,type:{$ne:"shared_brain"}})
                .select("link type title description collectionId embedding"),
            collectionModel
                .find({userId})
                .select("_id title")
        ]);

        const folderMap=new Map<string,string>();
        for(const col of userCollections){
            folderMap.set(String(col._id),col.title);
        };

        const recommendations=[];
        const msPerDay=1000*60*60*24;

        for(const evt of upcomingEvents){
            let eventVec=evt.embedding ?? [];
            if(eventVec.length===0){
                try {
                    eventVec=await generateEmbedding(buildEmbeddingText(`${evt.title} (${evt.category})`,evt.description));
                } catch {
                    eventVec=[];
                };
            };

            const scored:{
                _id:mongoose.Types.ObjectId;
                title:string;
                link:string;
                type:string;
                collectionId:mongoose.Types.ObjectId | null;
                score:number;
            }[]=[];

            for(const item of userItems){
                const folderTitle=item.collectionId ? (folderMap.get(String(item.collectionId)) ?? "") : "";
                const itemText=`${item.title} ${item.description ?? ""} ${folderTitle}`;

                if(hasConflictingOccasion(`${evt.title} ${evt.description ?? ""}`,itemText)){
                    continue;
                };

                const itemEmbedding=item.embedding ?? [];
                const hasVectors=eventVec.length>0 && itemEmbedding.length>0;
                const semantic=hasVectors ? cosineSimilarity(eventVec,itemEmbedding) : 0;
                const {bonus,titleHits}=computeKeywordBonus(evt.title,evt.category,itemText);
                const totalScore=semantic+bonus;

                const isStrongMatch=hasVectors
                    ? (titleHits>0 ? totalScore>=0.35 : bonus>0 ? totalScore>=0.45 : totalScore>=0.50)
                    : (titleHits>0 ? bonus>=0.14 : bonus>=0.18);
                if(isStrongMatch){
                    scored.push({
                        _id:item._id,
                        title:item.title,
                        link:item.link,
                        type:item.type,
                        collectionId:item.collectionId,
                        score:Number(totalScore.toFixed(3))
                    });
                };
            };

            scored.sort((a,b)=>b.score-a.score);

            const eventDayStart=new Date(evt.eventDate);
            eventDayStart.setHours(0,0,0,0);
            const daysUntil=Math.max(0,Math.round((eventDayStart.getTime()-start.getTime())/msPerDay));

            recommendations.push({
                event:{
                    _id:evt._id,
                    title:evt.title,
                    description:evt.description,
                    eventDate:evt.eventDate,
                    category:evt.category
                },
                daysUntil,
                suggestedContent:scored.slice(0,4)
            });
        };

        return res.status(200).json({
            message:"Upcoming recommendations generated",
            days,
            recommendations
        });
    } catch (error) {
        console.error("getUpcomingRecommendations failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

async function syncFeedIntoEvents(
    userId:string,
    feedUrl:string,
    source:"personal_ics"|"festival_ics",
    isFestivalFeed:boolean
):Promise<number>{
    const response=await safeFetch(feedUrl,{signal:AbortSignal.timeout(10000)},false);
    if(!response){
        throw new Error("Calendar feed URL is not a public address");
    };
    if(!response.ok){
        throw new Error(`Calendar feed returned status ${response.status}`);
    };

    const icsText=await response.text();
    const parsedEvents=parseIcsUpcomingEvents(icsText,15,isFestivalFeed);
    const activeUids:string[]=[];

    for(const evt of parsedEvents){
        activeUids.push(evt.uid);
        const existing=await eventModel
            .findOne({userId,source,externalUid:evt.uid})
            .select("_id title description eventDate category embedding");

        let embedding=existing?.embedding ?? [];
        const textChanged=!existing || existing.title!==evt.title || (existing.description ?? "")!==evt.description;
        if(
            existing &&
            !textChanged &&
            existing.category===evt.category &&
            existing.eventDate.getTime()===evt.eventDate.getTime() &&
            embedding.length>0
        ){
            continue;
        };

        if(textChanged || embedding.length===0){
            try {
                const textToEmbed=buildEmbeddingText(`${evt.title} (${evt.category})`,evt.description);
                embedding=await generateEmbedding(textToEmbed);
            } catch (embErr) {
                console.error("syncFeed embedding failed",embErr);
            };
        };

        await eventModel.findOneAndUpdate(
            {userId,source,externalUid:evt.uid},
            {
                $set:{
                    title:evt.title,
                    description:evt.description,
                    eventDate:evt.eventDate,
                    category:evt.category,
                    embedding
                }
            },
            {upsert:true,returnDocument:"after"}
        );
    };

    // remove stale synced events from this feed that are no longer upcoming
    await eventModel.deleteMany({
        userId,
        source,
        externalUid:{$nin:activeUids}
    });

    return parsedEvents.length;
};

function extractErrorCode(err:unknown):string{
    if(typeof err==="object" && err!==null){
        if("code" in err && typeof err.code==="string") return err.code;
        if("cause" in err) return extractErrorCode(err.cause);
    };
    return "";
};

function isNetworkUnavailable(err:unknown):boolean{
    const code=extractErrorCode(err);
    if(["ENOTFOUND","EAI_AGAIN","ETIMEDOUT","ECONNREFUSED","ECONNRESET","UND_ERR_CONNECT_TIMEOUT"].includes(code)){
        return true;
    };
    return err instanceof Error && (err.name==="TimeoutError" || err.name==="AbortError" || err.message==="fetch failed");
};

async function runUserCalendarSync(
    userId:string,
    strict=false
):Promise<{personalCount:number;festivalCount:number;offline:boolean}>{
    const user=await userModel.findById(userId).select("+calendarIcsUrl syncFestivals");
    if(!user){
        throw new Error("User not found");
    };

    let personalCount=0;
    let festivalCount=0;
    let offline=false;

    if(user.calendarIcsUrl && isSafeIcsUrl(user.calendarIcsUrl)){
        try {
            personalCount=await syncFeedIntoEvents(userId,user.calendarIcsUrl,"personal_ics",false);
        } catch (err) {
            if(!strict && isNetworkUnavailable(err)){
                offline=true;
                console.warn("Personal calendar feed unreachable (keeping cached events):",extractErrorCode(err) || "offline");
            }else{
                throw err;
            };
        };
    }else{
        await eventModel.deleteMany({userId,source:"personal_ics"});
    };

    try {
        festivalCount=await syncFeedIntoEvents(userId,INDIA_FESTIVAL_ICS_URL,"festival_ics",true);
    } catch (err) {
        if(!strict && isNetworkUnavailable(err)){
            offline=true;
            console.warn("Festival calendar feed unreachable (keeping cached events):",extractErrorCode(err) || "offline");
        }else{
            throw err;
        };
    };

    if(!offline){
        await userModel.updateOne({_id:userId},{$set:{lastCalendarSyncAt:new Date()}});
    };

    return {personalCount,festivalCount,offline};
};

// return current calendar sync settings without exposing the raw secret URL
export const getCalendarSyncSettings=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const user=await userModel.findById(userId).select("+calendarIcsUrl syncFestivals lastCalendarSyncAt");
        if(!user){
            return res.status(404).json({
                message:"User not found"
            })
        };

        return res.status(200).json({
            hasPersonalUrl:Boolean(user.calendarIcsUrl),
            syncFestivals:true,
            lastCalendarSyncAt:user.lastCalendarSyncAt ?? null
        });
    } catch (error) {
        console.error("getCalendarSyncSettings failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// save calendar sync preferences (.ics URL and festival toggle) and sync right away
export const updateCalendarSyncSettings=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=updateCalendarSyncSchema.safeParse(req.body);
        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        const {calendarIcsUrl,syncFestivals}=parsed.data;

        if(calendarIcsUrl!==undefined && calendarIcsUrl!=="" && (!isSafeIcsUrl(calendarIcsUrl) || !(await isPublicUrl(calendarIcsUrl,false)))){
            return res.status(400).json({
                message:"Provide a valid public HTTPS .ics calendar URL"
            })
        };

        const updates:{calendarIcsUrl?:string;syncFestivals?:boolean}={};
        if(calendarIcsUrl!==undefined) updates.calendarIcsUrl=calendarIcsUrl;
        if(syncFestivals!==undefined) updates.syncFestivals=syncFestivals;

        await userModel.updateOne({_id:userId},{$set:updates});
        const syncResult=await runUserCalendarSync(userId,true);

        const updatedUser=await userModel.findById(userId).select("+calendarIcsUrl syncFestivals lastCalendarSyncAt");

        return res.status(200).json({
            message:"Calendar settings updated and synced",
            ...syncResult,
            settings:{
                hasPersonalUrl:Boolean(updatedUser?.calendarIcsUrl),
                syncFestivals:true,
                lastCalendarSyncAt:updatedUser?.lastCalendarSyncAt ?? null
            }
        });
    } catch (error) {
        console.error("updateCalendarSyncSettings failed",error);
        return res.status(502).json({
            message:"Could not fetch calendar feed. Verify your .ics link and try again."
        });
    }
};

// manually or periodically trigger Google/festival .ics sync
export const syncCalendarEvents=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const result=await runUserCalendarSync(userId,false);

        return res.status(200).json({
            message:result.offline
                ? "Calendar host unreachable right now; keeping cached events"
                : "Calendars synced successfully",
            ...result
        });
    } catch (error) {
        console.error("syncCalendarEvents failed",error);
        return res.status(502).json({
            message:"Failed to sync calendar feed"
        });
    }
};
