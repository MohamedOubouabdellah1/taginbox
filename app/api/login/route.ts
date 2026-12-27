import { client, configured, origin, failure } from "../../../lib/server";
import { z } from "zod";
export async function POST(req: Request) {
  if (!configured || req.headers.get("origin") !== origin) return failure(403);
  try {
    const login = z
      .union([
        z.object({ email: z.email().max(254) }),
        z.object({ github: z.literal(true) }),
      ])
      .safeParse(await req.json());
    if (!login.success) return failure(400);
    const { supabase } = await client();
    const redirectTo = origin + "/auth/callback";
    if ("email" in login.data) {
      const { error } = await supabase.auth.signInWithOtp({
        email: login.data.email,
        options: { emailRedirectTo: redirectTo },
      });
      return error ? failure(400) : Response.json({ sent: true });
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    return error ? failure() : Response.json({ url: data.url });
  } catch {
    return failure();
  }
}
