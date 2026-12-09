import { createClient } from "@supabase/supabase-js";
import { isDemoMode } from "./demoMode.js";

const supabaseUrl = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const authStorageKey = supabaseUrl ? `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token` : "";
let persistAuthSession = true;

const sessionStorageAdapter = {
  getItem(key) {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  },
  setItem(key, value) {
    const target = persistAuthSession ? window.localStorage : window.sessionStorage;
    const other = persistAuthSession ? window.sessionStorage : window.localStorage;
    target.setItem(key, value);
    other.removeItem(key);
  },
  removeItem(key) {
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  },
};

export const supabase = !isDemoMode && supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        storage: sessionStorageAdapter,
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    if (isDemoMode) throw new Error("Supabase dinonaktifkan saat mode demo lokal aktif.");
    throw new Error("Supabase belum dikonfigurasi. Isi URL dan publishable key pada file .env lalu mulai ulang Vite.");
  }
  return supabase;
}

export function setSupabaseSessionPersistence(rememberMe) {
  persistAuthSession = Boolean(rememberMe);
  if (!authStorageKey) return;
  const source = persistAuthSession ? window.sessionStorage : window.localStorage;
  const target = persistAuthSession ? window.localStorage : window.sessionStorage;
  const existing = source.getItem(authStorageKey);
  if (existing) {
    target.setItem(authStorageKey, existing);
    source.removeItem(authStorageKey);
  }
}
