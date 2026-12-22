import { createClient } from "@/lib/supabase/server";
import ResetPasswordForm from "./reset-password-form";

export default async function ResetPassword({ searchParams }: {
  searchParams: Promise<{ error?: string; verified?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return <ResetPasswordForm valid={Boolean(user) && params.verified === "1" && !params.error} />;
}
