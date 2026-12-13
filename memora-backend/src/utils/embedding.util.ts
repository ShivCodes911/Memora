import type {FeatureExtractionPipeline} from "@huggingface/transformers";

let extractorPromise:Promise<FeatureExtractionPipeline>|null=null;

// on by default (localhost); set ENABLE_EMBEDDINGS=false on Render to never load the ML model
export function embeddingsEnabled():boolean{
    return process.env.ENABLE_EMBEDDINGS!=="false";
};

// load the model once and reuse across requests
async function getExtractor():Promise<FeatureExtractionPipeline>{
    if(!extractorPromise){
        // imported here, not at the top: with embeddings off the ML runtime (~170 MB) is never loaded
        extractorPromise=import("@huggingface/transformers")
            .then(({pipeline})=>pipeline("feature-extraction","Xenova/all-MiniLM-L6-v2"))
            .catch((error:unknown)=>{
                extractorPromise=null;
                throw error;
            });
    };
    return extractorPromise;
};

export function buildEmbeddingText(title:string,description?:string):string{
    const cleanTitle=title.trim();
    const cleanDesc=(description ?? "").trim();
    return cleanDesc ? `${cleanTitle}. ${cleanDesc}` : cleanTitle;
};

export async function generateEmbedding(input:unknown):Promise<number[]>{
    // switched off: same result as "no embedding", every caller already handles []
    if(!embeddingsEnabled()){
        return [];
    };

    if(typeof input!=="string" || !input.trim()){
        return [];
    };

    const extractor=await getExtractor();
    const output=await extractor(input.trim(),{pooling:"mean",normalize:true});
    const rawData=output.data;
    const vector:number[]=[];

    for(let i=0;i<rawData.length;i++){
        const val=rawData[i];
        if(typeof val==="number"){
            vector.push(val);
        };
    };

    return vector;
};

export function cosineSimilarity(a:number[],b:number[]):number{
    if(a.length===0 || a.length!==b.length){
        return 0;
    };

    let dot=0;
    let normA=0;
    let normB=0;

    for(let i=0;i<a.length;i++){
        const valA=a[i];
        const valB=b[i];
        if(valA===undefined || valB===undefined){
            continue;
        };
        dot+=valA*valB;
        normA+=valA*valA;
        normB+=valB*valB;
    };

    if(normA===0 || normB===0){
        return 0;
    };

    return dot/(Math.sqrt(normA)*Math.sqrt(normB));
};

// catch same video/post across slightly different URLs (e.g. youtu.be vs watch?v=, tracking params)
export function normalizeUrlForMatch(input:unknown):string{
    if(typeof input!=="string" || !input.trim()){
        return "";
    };

    try{
        const raw=input.trim();
        const url=new URL(raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`);
        const host=url.hostname.replace(/^www\./i,"").toLowerCase();

        if(host==="youtu.be" && url.pathname.length>1){
            const videoId=url.pathname.slice(1).split("/")[0];
            return videoId ? `youtube.com/watch?v=${videoId}` : `${host}${url.pathname}`;
        };

        if(host==="youtube.com" && url.pathname==="/watch"){
            const v=url.searchParams.get("v");
            if(v) return `youtube.com/watch?v=${v}`;
        };

        // strip common tracking params
        ["utm_source","utm_medium","utm_campaign","utm_term","utm_content","si","igsh","ref"].forEach((p)=>{
            url.searchParams.delete(p);
        });

        const cleanPath=url.pathname.replace(/\/+$/,"");
        const query=url.searchParams.toString();
        return `${host}${cleanPath}${query ? `?${query}` : ""}`.toLowerCase();
    }catch{
        return input.trim().toLowerCase();
    };
};
