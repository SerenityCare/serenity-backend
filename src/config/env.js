import "dotenv/config";

export const env = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || "",
  openAiApiKey: process.env.OPENAI_API_KEY || "",
  openAiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  nodeEnv: process.env.NODE_ENV || "development",
  supabaseUrl: process.env.SUPABASE_URL || "https://lmbnaakoixwbtrulvfry.supabase.co",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  mobileAuthRedirectUrl: process.env.MOBILE_AUTH_REDIRECT_URL || "serenitycare://auth/set-password"
};

if (!env.supabaseUrl) {
  throw new Error("Missing SUPABASE_URL");
}

if (!env.supabaseServiceRoleKey || !env.supabaseAnonKey) {
  throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY");
}
