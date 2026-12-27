import { client, origin } from "../../../lib/server";
import { z } from "zod";
export async function GET(req: Request) {
  try {
    const code = z
      .string()
      .min(1)
      .max(2048)
      .parse(new URL(req.url).searchParams.get("code"));
    const { supabase, remember } = await client();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      remember(data.session);
      return Response.redirect(origin + "/", 303);
    }
  } catch {}
  return Response.redirect(origin + "/?auth=failed", 303);
}
