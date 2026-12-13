import type {Request,Response} from "express";
import { z } from "zod";
import { toWebLink } from "../../utils/validateLink.util.js";

// the topics on the Trending page, one DEV.to tag each
const SECTIONS=[
    {key:"ai",topic:"AI",emoji:"🤖",tag:"ai"},
    {key:"webdev",topic:"Web Dev",emoji:"🌐",tag:"webdev"},
    {key:"javascript",topic:"JavaScript",emoji:"⚡",tag:"javascript"},
    {key:"python",topic:"Python",emoji:"🐍",tag:"python"},
    {key:"devops",topic:"DevOps & Cloud",emoji:"☁️",tag:"devops"},
    {key:"security",topic:"Security",emoji:"🔐",tag:"security"},
    {key:"opensource",topic:"Open Source",emoji:"🌱",tag:"opensource"},
    {key:"career",topic:"Career",emoji:"💼",tag:"career"}
] as const;

const MAX_ITEMS=24;
const CACHE_TTL_MS=30*60*1000;

interface trendingItem {
    id:string;
    title:string;
    url:string;
    source:string;
    type:"article";
    thumbnail?:string;
    score:string;
    publishedAt:string;
}

// only the fields we use; anything else in DEV.to's reply is ignored
const devArticleSchema=z.object({
    id:z.number(),
    title:z.string(),
    url:z.string(),
    cover_image:z.string().nullable().optional(),
    social_image:z.string().nullable().optional(),
    public_reactions_count:z.number(),
    published_at:z.string(),
    user:z.object({name:z.string()})
});

// DEV.to's reply is outside data: check every post, skip the broken ones
function toTrendingItem(raw:unknown):trendingItem|null{
    const parsed=devArticleSchema.safeParse(raw);
    if(!parsed.success) return null;

    const article=parsed.data;
    // only http/https links reach the frontend's <a href> and <img src>
    const url=toWebLink(article.url);
    if(!url) return null;

    const item:trendingItem={
        id:`dev-${article.id}`,
        title:article.title.slice(0,200),
        url,
        source:article.user.name,
        type:"article",
        score:`${article.public_reactions_count} reactions`,
        publishedAt:article.published_at
    };

    const thumbnail=toWebLink(article.cover_image ?? article.social_image);
    if(thumbnail) item.thumbnail=thumbnail;

    return item;
}

// DEV.to answers 429 to quick bursts, so real requests are spaced at least 600ms apart
const GAP_MS=600;
let lastFetchAt=0;

async function waitForTurn(){
    const wait=lastFetchAt+GAP_MS-Date.now();
    if(wait>0) await new Promise((resolve)=>setTimeout(resolve,wait));
    lastFetchAt=Date.now();
}

// one cache shared by all users: DEV.to is asked at most once per tag every 30 min
const cache=new Map<string,{fetchedAt:number; items:trendingItem[]}>();

async function loadTag(tag:string):Promise<trendingItem[]>{
    const cached=cache.get(tag);
    if(cached && Date.now()-cached.fetchedAt<CACHE_TTL_MS) return cached.items;

    try {
        await waitForTurn();
        const response=await fetch(
            `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&top=7&per_page=${MAX_ITEMS}`,
            {headers:{Accept:"application/json","User-Agent":"Memora/1.0"},signal:AbortSignal.timeout(10000)}
        );
        if(!response.ok) throw new Error(`DEV.to responded ${response.status}`);

        const data:unknown=await response.json();
        if(!Array.isArray(data)) throw new Error("DEV.to reply is not a list");

        const items=data
            .map(toTrendingItem)
            .filter((item):item is trendingItem=>item!==null)
            .slice(0,MAX_ITEMS);

        cache.set(tag,{fetchedAt:Date.now(),items});
        return items;
    } catch (error) {
        // DEV.to down → keep showing the last good list, even if it's old
        if(cached) return cached.items;
        throw error;
    }
}

// every section; one failing tag doesn't break the others
export const getTrending=async(_req:Request,res:Response)=>{
    try {
        // one tag at a time (not in parallel), so waitForTurn can space out the requests
        const sections=[];
        for(const section of SECTIONS){
            let items:trendingItem[]|null=null;
            try {
                items=await loadTag(section.tag);
            } catch (error) {
                console.error("getTrending failed for tag",section.tag,error);
            };
            sections.push({
                ...section,
                sourceName:"DEV.to",
                sourceUrl:`https://dev.to/t/${section.tag}/top/week`,
                items:items ?? [],
                error:items ? null : `Couldn't load ${section.topic} right now.`
            });
        }

        return res.status(200).json({
            message:"Trending fetched",
            sections
        })
    } catch (error) {
        console.error("getTrending failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
