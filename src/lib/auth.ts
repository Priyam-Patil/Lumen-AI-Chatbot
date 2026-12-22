import { createClient } from "@/lib/supabase/server";
export async function authorized(){if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)return false;const supabase=await createClient();const {data:{user},error}=await supabase.auth.getUser();return Boolean(user&&!error)}
export function accessConfigured(){return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&&process.env.GEMINI_API_KEY)}
export function sameOrigin(request:Request){const origin=request.headers.get("origin");if(!origin)return true;try{return new URL(origin).host===request.headers.get("host")}catch{return false}}
