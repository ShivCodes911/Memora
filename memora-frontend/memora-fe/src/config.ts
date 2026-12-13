
// set VITE_BACKEND_URL in Vercel (e.g. https://memora-api.onrender.com); falls back to local dev
export const BACKEND_URL=(import.meta.env.VITE_BACKEND_URL ?? "http://localhost:3000").replace(/\/$/,"")
