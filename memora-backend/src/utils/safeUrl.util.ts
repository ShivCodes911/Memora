import dns from "node:dns/promises";
import net from "node:net";

// true for loopback, private, link-local and other non-public addresses
function isPrivateIp(ip:string):boolean{
    const lower=ip.toLowerCase();
    if(net.isIPv4(lower)){
        const [a=0,b=0]=lower.split(".").map(Number);
        return a===0 || a===10 || a===127 || (a===169 && b===254) || (a===172 && b>=16 && b<=31) || (a===192 && b===168) || (a===100 && b>=64 && b<=127);
    };
    return lower==="::" || lower==="::1" || lower.startsWith("::ffff:") || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
};

// url must be http(s) and its host must resolve only to public addresses (SSRF protection)
export async function isPublicUrl(rawUrl:string,allowHttp:boolean):Promise<boolean>{
    try{
        const url=new URL(rawUrl);
        if(url.protocol!=="https:" && !(allowHttp && url.protocol==="http:")) return false;

        // "[::1]" → "::1"
        const host=url.hostname.replace(/^\[|\]$/g,"");
        const addresses=await dns.lookup(host,{all:true});
        return addresses.length>0 && addresses.every((address)=>!isPrivateIp(address.address));
    }catch{
        return false;
    }
};

// fetch that checks the url again on every redirect (max 3), returns null if any hop is not public
export async function safeFetch(rawUrl:string,init:RequestInit,allowHttp:boolean):Promise<Response|null>{
    let currentUrl=rawUrl;
    for(let hop=0;hop<=3;hop++){
        if(!(await isPublicUrl(currentUrl,allowHttp))) return null;

        const response=await fetch(currentUrl,{...init,redirect:"manual"});
        const location=response.headers.get("location");
        if(response.status<300 || response.status>=400 || !location) return response;

        currentUrl=new URL(location,currentUrl).href;
    };
    return null;
};
