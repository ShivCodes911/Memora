import { z } from "zod";

export interface chatTurn {
    role:"user"|"model";
    text:string;
}

// carries the HTTP status the controller should answer with
export class GeminiError extends Error {
    status:number;
    constructor(message:string,status:number){
        super(message);
        this.status=status;
    }
}

// flash-lite first: it starts answering much sooner; the bigger models are the backup
const FALLBACK_MODELS=["gemini-3.1-flash-lite","gemini-3.8-flash","gemini-3.5-flash"];

// GEMINI_MODEL from .env first, then the fallbacks
function modelsToTry():string[]{
    const fromEnv=process.env.GEMINI_MODEL?.trim();
    return fromEnv ? [fromEnv,...FALLBACK_MODELS.filter((model)=>model!==fromEnv)] : FALLBACK_MODELS;
}

// only the parts of Gemini's reply we read
const geminiReplySchema=z.object({
    candidates:z.array(z.object({
        content:z.object({
            parts:z.array(z.object({
                text:z.string().optional(),
                thought:z.boolean().optional()
            })).optional()
        }).optional(),
        finishReason:z.string().optional()
    })).optional()
});

// statuses where another model may still work: not found, rate limited, overloaded
const TRY_NEXT=new Set([404,429,500,503]);

// one piece of Gemini's stream → its answer text (thought parts skipped)
function textFromChunk(json:string):string{
    try {
        const parsed=geminiReplySchema.safeParse(JSON.parse(json));
        const parts=parsed.success ? parsed.data.candidates?.[0]?.content?.parts ?? [] : [];
        return parts.filter((part)=>!part.thought).map((part)=>part.text ?? "").join("");
    } catch {
        return "";
    }
}

// streams the answer: onText gets each new piece, the full text is returned at the end
export async function streamGemini(systemText:string,turns:chatTurn[],onText:(text:string)=>void,signal:AbortSignal):Promise<string>{
    // read here, not at the top: imports run before dotenv.config() in server.ts
    const apiKey=process.env.GEMINI_API_KEY;

    if(!apiKey){
        throw new GeminiError("GEMINI_API_KEY missing in .env",500);
    };

    let lastError=new GeminiError("No Gemini model answered",503);

    for(const model of modelsToTry()){
        let response:Response;
        try {
            // alt=sse → Gemini sends the answer in pieces instead of all at once
            response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,{
                method:"POST",
                // key in a header, never in the URL (URLs end up in logs)
                headers:{"Content-Type":"application/json","x-goog-api-key":apiKey},
                body:JSON.stringify({
                    systemInstruction:{parts:[{text:systemText}]},
                    contents:turns.map((turn)=>({role:turn.role,parts:[{text:turn.text}]})),
                    // 800 tokens: room for a table or code block; the prompt keeps answers under 300 words
                    // low thinking: faster replies, and thinking can't eat the whole budget
                    generationConfig:{maxOutputTokens:800,thinkingConfig:{thinkingLevel:"low"}}
                }),
                // stops on timeout OR when the user closes the tab
                signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])
            });
        } catch (error) {
            if(signal.aborted) throw error;
            // timeout or network error → try the next model
            console.error("streamGemini failed",model,error);
            lastError=new GeminiError(`${model} did not answer in time`,503);
            continue;
        }

        if(!response.ok || !response.body){
            console.error("streamGemini failed",model,response.status);
            if(TRY_NEXT.has(response.status)){
                lastError=new GeminiError(`${model} returned ${response.status}`,response.status===429 ? 429 : 503);
                continue;
            };
            // 400/401/403: bad key or bad request, another model won't help
            throw new GeminiError(`Gemini rejected the request (${response.status})`,500);
        };

        // the model is answering now: no more fallback, a failure here is a 502
        const reader=response.body.getReader();
        const decoder=new TextDecoder();
        let buffer="";
        let full="";
        try {
            while(true){
                const {done,value}=await reader.read();
                if(done) break;
                buffer+=decoder.decode(value,{stream:true});
                // each "data: {...}" line is one piece; the last line may be incomplete, keep it
                const lines=buffer.split(/\r?\n/);
                buffer=lines.pop() ?? "";
                for(const line of lines){
                    if(!line.startsWith("data:")) continue;
                    const text=textFromChunk(line.slice(5));
                    if(text){
                        full+=text;
                        onText(text);
                    };
                }
            }
        } catch (error) {
            if(signal.aborted) throw error;
            console.error("streamGemini failed",model,error);
            throw new GeminiError(`${model} stopped mid-answer`,502);
        }

        if(!full.trim()){
            // blocked by safety filters, or an empty answer
            throw new GeminiError("Gemini returned no answer",502);
        };

        return full.trim();
    }

    throw lastError;
}
