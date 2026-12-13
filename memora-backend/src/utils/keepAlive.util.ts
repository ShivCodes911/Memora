// render free tier sleeps after 15 min without requests, so ping our own /health every 14 min
const PING_EVERY_MS=14*60*1000;

export function startKeepAlive():void{
    // render sets this automatically (e.g. https://memora-api.onrender.com), so nothing runs locally
    const baseUrl=process.env.RENDER_EXTERNAL_URL;
    if(!baseUrl){
        return;
    };

    setInterval(async()=>{
        try {
            const response=await fetch(`${baseUrl}/health`,{signal:AbortSignal.timeout(10000)});
            if(!response.ok){
                console.error("keepAlive ping failed",response.status);
            };
        } catch (error) {
            console.error("keepAlive ping failed",error);
        }
    },PING_EVERY_MS);
};
