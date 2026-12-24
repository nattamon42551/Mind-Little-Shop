// ตั้งค่าจาก Supabase Dashboard > Connect / Project API Keys
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY";
const db = window.supabase && /^https:\/\//.test(SUPABASE_URL) && !SUPABASE_ANON_KEY.startsWith("YOUR_")
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
