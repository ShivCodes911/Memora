// IST is always UTC+5:30 (India has no daylight saving)
const IST_OFFSET_MS=(5*60+30)*60*1000;

// 12:00 PM IST, `days` calendar days after today (in IST)
export function noonIstAfterDays(days:number,now:Date=new Date()):Date{
    // shift the clock so the UTC getters read the Indian date
    const ist=new Date(now.getTime()+IST_OFFSET_MS);
    const noonIst=Date.UTC(ist.getUTCFullYear(),ist.getUTCMonth(),ist.getUTCDate()+days,12,0,0);
    // shift back to the real moment in time
    return new Date(noonIst-IST_OFFSET_MS);
}
