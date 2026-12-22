import { createClient as createSupabaseClient } from "@supabase/supabase-js";
export function createAdminClient(){const key=process.env.SUPABASE_SECRET_KEY;if(!key)throw new Error("Server secret key is not configured.");return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,key,{auth:{autoRefreshToken:false,persistSession:false}})}
