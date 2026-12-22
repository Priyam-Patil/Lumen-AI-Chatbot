import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/auth";
export const runtime="nodejs";
export async function GET(){const s=await createClient();const {data:{user}}=await s.auth.getUser();return NextResponse.json({configured:Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&&process.env.GEMINI_API_KEY),authenticated:Boolean(user),email:user?.email??null})}
export async function POST(request:Request){if(!sameOrigin(request))return NextResponse.json({error:"Invalid origin."},{status:403});const s=await createClient();let b;try{b=await request.json()}catch{return NextResponse.json({error:"Invalid request."},{status:400})}const email=typeof b.email==="string"?b.email.trim():"",password=typeof b.password==="string"?b.password:"",action=b.action;if(email.length>254||password.length>256)return NextResponse.json({error:"Invalid email or password."},{status:400});let error;
if(action==="register"){if(password.length<12)return NextResponse.json({error:"Use a password with at least 12 characters."},{status:400});({error}=await s.auth.signUp({email,password,options:{emailRedirectTo:`${new URL(request.url).origin}/auth/callback`}}))}
else if(action==="verify"){if(typeof b.token!=="string"||!/^[0-9]{8}$/.test(b.token))return NextResponse.json({error:"Enter the 8-digit email verification code."},{status:400});({error}=await s.auth.verifyOtp({email,token:b.token,type:"signup"}))}
else if(action==="login"){({error}=await s.auth.signInWithPassword({email,password}))}
else if(action==="recover"){
  const origin=new URL(request.headers.get("origin")||request.url).origin;
  ({error}=await s.auth.resetPasswordForEmail(email,{redirectTo:`${origin}/auth/callback?flow=recovery`}))
}
else if(action==="reset"){
  if(password.length<12)return NextResponse.json({error:"Use a password with at least 12 characters."},{status:400});
  if(password!==b.confirmPassword)return NextResponse.json({error:"Passwords do not match."},{status:400});
  const {data:{user}}=await s.auth.getUser();
  if(!user)return NextResponse.json({error:"Your recovery link is invalid or expired. Request a new one."},{status:401});
  ({error}=await s.auth.updateUser({password}));
  if(!error)await s.auth.signOut();
}
else return NextResponse.json({error:"Unknown authentication action."},{status:400});if(error)return NextResponse.json({error:error.message},{status:400});return NextResponse.json({ok:true})}
export async function DELETE(request:Request){if(!sameOrigin(request))return NextResponse.json({error:"Invalid origin."},{status:403});const s=await createClient();const {error}=await s.auth.signOut();return NextResponse.json({ok:!error},{status:error?400:200})}
