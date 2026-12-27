import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import {
  admin,
  client,
  configured,
  failure,
  origin,
} from "../../../lib/server";
import { unseal } from "../../../lib/secrets";
import { ApiError, sources, type Token } from "../../../lib/connectors/types";
import {
  available,
  connect,
  connectors,
  sync,
  type Connection,
} from "../../../lib/sync";
export const maxDuration = 300;
const source = z.enum(sources);
const action = z.discriminatedUnion("op", [
  z.object({ op: z.literal("connect"), source }),
  z.object({
    op: z.literal("token"),
    source,
    token: z
      .string()
      .trim()
      .max(400)
      .regex(/^(pk_|ghp_|github_pat_)\w+$/),
  }),
  z.object({ op: z.literal("disconnect"), source }),
  z.object({ op: z.literal("sync") }),
]);
export async function GET() {
  try {
    if (!configured) return failure(401);
    const user = await (await client()).restore();
    if (!user) return failure(401);
    const { data, error } = available()
      ? await admin()
          .from("connections")
          .select("source,login,status,synced_at,syncing_at")
          .eq("user_id", user.id)
      : { data: [], error: null };
    if (error) return failure();
    const slug = process.env.GITHUB_APP_SLUG;
    return Response.json(
      {
        sources: sources.map((s) => {
          const row = data.find((d) => d.source === s);
          return {
            source: s,
            available: available(),
            oauth: connectors[s].configured(),
            login: row?.login ?? null,
            expired: row?.status === "expired",
            syncing: !!row?.syncing_at,
            syncedAt: row?.synced_at ?? null,
          };
        }),
        install: slug
          ? `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`
          : null,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return failure();
  }
}
export async function POST(req: Request) {
  if (!configured || req.headers.get("origin") !== origin) return failure(403);
  try {
    const parsed = action.safeParse(await req.json());
    if (!parsed.success) return failure(400);
    const user = await (await client()).restore();
    if (!user || req.headers.get("x-owner") !== user.id) return failure(401);
    const a = parsed.data;
    if (a.op === "connect") {
      if (!available() || !connectors[a.source].configured())
        return failure(400);
      const state = user.id + "." + randomBytes(24).toString("base64url");
      (await cookies()).set("ti-o", state, {
        httpOnly: true,
        sameSite: "lax",
        secure: origin.startsWith("https:"),
        path: "/api/connect",
        maxAge: 600,
      });
      return Response.json({
        url: connectors[a.source].authorizeUrl(
          state,
          `${origin}/api/connect/${a.source}/callback`,
        ),
      });
    }
    if (!available()) return Response.json({ ok: true });
    if (a.op === "token") {
      if (a.token.startsWith("pk_") !== (a.source === "clickup"))
        return failure(400);
      try {
        const id = await connect(user.id, a.source, { access: a.token });
        after(() => sync(id));
        return Response.json({ ok: true });
      } catch (e) {
        return failure(e instanceof ApiError && e.status === 401 ? 400 : 503);
      }
    }
    if (a.op === "sync") {
      const { data, error } = await admin()
        .from("connections")
        .select("id,source")
        .eq("user_id", user.id)
        .eq("status", "active")
        .or(
          `synced_at.is.null,synced_at.lt."${new Date(Date.now() - 50000).toISOString()}"`,
        );
      if (error) return failure();
      const results = await Promise.all(data.map((c) => sync(c.id)));
      return Response.json({ ok: true, changed: results.some(Boolean) });
    }
    const { data } = await admin()
      .from("connections")
      .delete()
      .eq("user_id", user.id)
      .eq("source", a.source)
      .select()
      .maybeSingle();
    const c = data as Connection | null;
    if (c)
      try {
        await connectors[c.source].revoke(
          (JSON.parse(unseal(c.token)) as Token).access,
          c.hooks,
        );
      } catch {
        console.error("revoke failed", c.source, c.id);
      }
    return Response.json({ ok: true });
  } catch {
    return failure();
  }
}
