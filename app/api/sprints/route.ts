import { z } from "zod";
import {
  admin,
  client,
  configured,
  origin,
  failure,
} from "../../../lib/server";
import { available, context, failed, type Connection } from "../../../lib/sync";
import { day, priorities, selection } from "../../../lib/planner";
import { get } from "../../../lib/connectors/clickup";
import { ticket, sprints } from "../../../lib/connectors/sprints";
export const maxDuration = 300;
const input = z.object({
  prefs: selection,
  add: z
    .string()
    .regex(/^[\w-]+$/)
    .max(100)
    .optional(),
});
export async function POST(req: Request) {
  if (!configured || req.headers.get("origin") !== origin) return failure(403);
  try {
    const user = await (await client()).restore();
    if (!user || req.headers.get("x-owner") !== user.id) return failure(401);
    const parsed = input.safeParse(await req.json());
    if (!parsed.success) return failure(400);
    if (!available()) return failure(404);
    const { data, error } = await admin()
      .from("connections")
      .select()
      .eq("user_id", user.id)
      .eq("source", "clickup")
      .maybeSingle();
    if (error) return failure();
    const c = data as Connection & { status: string };
    if (!c) return failure(404);
    if (c.status === "expired") return failure(403);
    if (c.retry_at && Date.parse(c.retry_at) > Date.now()) return failure(429);
    try {
      const ctx = await context(c);
      const { prefs, add } = parsed.data;
      if (!add)
        return Response.json(await sprints(ctx, prefs), {
          headers: { "Cache-Control": "private, no-store" },
        });
      const raw = await get(ctx.access, "/task/" + add);
      const t = ticket(raw, raw.list.name, ctx);
      const priority = priorities.find((v) => v === t.priority) || "normal";
      const title = t.title.trim().slice(0, 180);
      const { error } = await admin()
        .from("todos")
        .upsert(
          {
            user_id: user.id,
            id: crypto.randomUUID(),
            title,
            priority,
            due: t.due,
            anchor: day(ctx.zone),
            rank: Date.now(),
            source: "clickup",
            external_id: t.id,
            origin: {
              title,
              priority,
              due: t.due,
              place: t.sprint,
              status: t.status,
              closed: t.closed,
              reason: "sprint",
              actor: null,
              url: t.url,
              summary: "",
              taggedAt: new Date(t.updated).toISOString(),
            },
          },
          { onConflict: "user_id,source,external_id", ignoreDuplicates: true },
        );
      return error ? failure() : Response.json({ ok: true });
    } catch (e) {
      const state = await failed(c, e);
      return failure(
        state === "limited" ? 429 : state === "expired" ? 403 : 503,
      );
    }
  } catch {
    return failure();
  }
}
