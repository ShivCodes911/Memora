import type { eventCategory } from "../models/event.model.js";

export type EventCategoryType=(typeof eventCategory)[number];

export const INDIA_FESTIVAL_ICS_URL="https://calendar.google.com/calendar/ical/en.indian%23holiday%40group.v.calendar.google.com/public/basic.ics";

export interface ParsedIcsEvent{
    uid:string;
    title:string;
    description:string;
    eventDate:Date;
    category:EventCategoryType;
};

// reject non-https or local/private network URLs (SSRF protection)
export function isSafeIcsUrl(rawUrl:string):boolean{
    try{
        const url=new URL(rawUrl.trim());
        if(url.protocol!=="https:") return false;

        const host=url.hostname.toLowerCase();
        if(!host || host==="localhost" || host.endsWith(".local")) return false;
        if(host==="::1" || host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") || host.startsWith("169.254.")){
            return false;
        };
        if(/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;

        return true;
    }catch{
        return false;
    }
};

function parseIcsDate(rawVal:string):Date|null{
    const clean=rawVal.trim();
    const match=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(clean);
    if(!match) return null;

    const year=Number(match[1]);
    const month=Number(match[2])-1;
    const day=Number(match[3]);
    const hour=Number(match[4] ?? 0);
    const min=Number(match[5] ?? 0);
    const sec=Number(match[6] ?? 0);

    if(match[7]==="Z"){
        return new Date(Date.UTC(year,month,day,hour,min,sec));
    };
    return new Date(year,month,day,hour,min,sec);
};

function unescapeIcsText(val:string):string{
    return val
        .replace(/\\n/gi," ")
        .replace(/\\,/g,",")
        .replace(/\\;/g,";")
        .replace(/\\\\/g,"\\")
        .trim();
};

export function inferEventCategory(title:string,isFestivalFeed:boolean):EventCategoryType{
    if(isFestivalFeed) return "festival";
    const lower=title.toLowerCase();

    if(/\b(birthday|bday|b'day|anniversary)\b/.test(lower)) return "birthday";
    if(/\b(diwali|holi|eid|christmas|rakhi|onam|pongal|navratri|ganesh|puja|dussehra|festival|new year)\b/.test(lower)) return "festival";
    if(/\b(exam|test|quiz|viva|midsem|endsem|assignment|syllabus|gate|lab)\b/.test(lower)) return "exam";
    if(/\b(flight|trip|travel|vacation|hotel|train|tour)\b/.test(lower)) return "travel";
    if(/\b(interview|meeting|deadline|standup|project|presentation|office)\b/.test(lower)) return "work";
    if(/\b(buy|shop|shopping|gift|order)\b/.test(lower)) return "shopping";

    return "other";
};

export function parseIcsUpcomingEvents(icsText:string,windowDays=45,isFestivalFeed=false):ParsedIcsEvent[]{
    // unfold RFC 5545 folded lines
    const unfolded=icsText.replace(/\r?\n[ \t]/g,"");
    const lines=unfolded.split(/\r?\n/);

    const now=new Date();
    const windowStart=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const windowEnd=new Date(windowStart);
    windowEnd.setDate(windowEnd.getDate()+windowDays);
    windowEnd.setHours(23,59,59,999);

    const results:ParsedIcsEvent[]=[];
    let inEvent=false;
    let uid="";
    let summary="";
    let description="";
    let dtStartRaw="";
    let rrule="";

    for(const line of lines){
        if(line==="BEGIN:VEVENT"){
            inEvent=true;
            uid="";
            summary="";
            description="";
            dtStartRaw="";
            rrule="";
            continue;
        };

        if(line==="END:VEVENT"){
            if(inEvent && summary && dtStartRaw){
                const parsedStart=parseIcsDate(dtStartRaw);
                if(parsedStart){
                    let effectiveDate=parsedStart;

                    // project repeating yearly events (e.g. Son's Birthday) onto current/next year
                    if(/FREQ=YEARLY/i.test(rrule)){
                        const candidate=new Date(windowStart.getFullYear(),parsedStart.getMonth(),parsedStart.getDate());
                        if(candidate<windowStart){
                            candidate.setFullYear(candidate.getFullYear()+1);
                        };
                        effectiveDate=candidate;
                    };

                    if(effectiveDate>=windowStart && effectiveDate<=windowEnd){
                        const cleanTitle=unescapeIcsText(summary);
                        const fallbackUid=`${cleanTitle}-${effectiveDate.toISOString().slice(0,10)}`;
                        results.push({
                            uid:uid.trim() || fallbackUid,
                            title:cleanTitle,
                            description:unescapeIcsText(description),
                            eventDate:effectiveDate,
                            category:inferEventCategory(cleanTitle,isFestivalFeed)
                        });
                    };
                };
            };
            inEvent=false;
            continue;
        };

        if(!inEvent) continue;

        const sepIdx=line.indexOf(":");
        if(sepIdx===-1) continue;

        const keyPart=(line.slice(0,sepIdx).split(";")[0] ?? "").toUpperCase();
        const val=line.slice(sepIdx+1);

        if(keyPart==="UID") uid=val;
        else if(keyPart==="SUMMARY") summary=val;
        else if(keyPart==="DESCRIPTION") description=val;
        else if(keyPart==="DTSTART") dtStartRaw=val;
        else if(keyPart==="RRULE") rrule=val;
    };

    return results;
};
