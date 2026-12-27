import { createClient, type Session } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const origin =
  process.env.APP_ORIGIN ||
  (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");
export const configured = !!(
  process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY
);
export const failure = (status = 503) =>
  Response.json({ error: true }, { status });
/** Bypasses row-level security: every query must name the user or the connection. */
export const admin = () =>
  createClient(
    z.url().parse(process.env.SUPABASE_URL),
    z.string().min(1).parse(process.env.SUPABASE_SECRET_KEY),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
export async function client() {
  const jar = await cookies();
  const opts = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: origin.startsWith("https:"),
  };
  const memory = new Map<string, string>();
  // Persist only the PKCE verifier between auth requests. Never serialize the provider session.
  const key = "ti-code-verifier";
  const supabase = createClient(
    z.url().parse(process.env.SUPABASE_URL),
    z.string().min(1).parse(process.env.SUPABASE_PUBLISHABLE_KEY),
    {
      auth: {
        storageKey: "ti",
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: "pkce",
        persistSession: true,
        storage: {
          getItem(k) {
            return k === key
              ? (jar.get(key)?.value ?? null)
              : (memory.get(k) ?? null);
          },
          setItem(k, v) {
            if (k === key) jar.set(key, v, { ...opts, maxAge: 3600 });
            else memory.set(k, v);
          },
          removeItem(k) {
            if (k === key) jar.delete(key);
            else memory.delete(k);
          },
        },
      },
    },
  );
  const remember = (session: Session) => {
    jar.set("ti-a", session.access_token, { ...opts, maxAge: 2592000 });
    jar.set("ti-r", session.refresh_token, { ...opts, maxAge: 2592000 });
  };
  async function restore() {
    const a = jar.get("ti-a")?.value,
      r = jar.get("ti-r")?.value;
    if (!a || !r) return null;
    const { data, error } = await supabase.auth.setSession({
      access_token: a,
      refresh_token: r,
    });
    if (error || !data.session) {
      if (error?.status && error.status >= 500) throw error;
      return null;
    }
    if (data.session.access_token !== a) remember(data.session);
    return data.session.user;
  }
  function clear() {
    for (const k of ["ti-a", "ti-r", key]) jar.delete(k);
  }
  return { supabase, remember, restore, clear };
}
