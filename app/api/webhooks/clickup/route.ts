import { after } from "next/server";
import { z } from "zod";
import { admin, failure } from "../../../../lib/server";
import { signed, unseal } from "../../../../lib/secrets";
import { assignments } from "../../../../lib/connectors/clickup";
import { available, receive, type Connection } from "../../../../lib/sync";
export const maxDuration = 60;
export async function POST(req: Request) {
  if (!available("clickup")) return failure();
  try {
    const id = z.uuid().parse(new URL(req.url).searchParams.get("c"));
    const raw = await req.text();
    const p = JSON.parse(raw);
    const { data, error } = await admin()
      .from("connections")
      .select()
      .eq("id", id)
      .eq("source", "clickup")
      .maybeSingle();
    if (error) return failure();
    const c = data as Connection | null;
    const hook = c?.hooks.find((h) => h.id === p.webhook_id);
    if (!c || !hook) return failure(404);
    if (!signed(raw, unseal(hook.secret), req.headers.get("x-signature")))
      return failure(401);
    const task = z.string().parse(p.task_id);
    // Every comment in the workspace arrives here; only spend an API call on
    // those that could concern this user.
    let relevant = raw.includes(c.account_id);
    if (!relevant) {
      const { data } = await admin()
        .from("todos")
        .select("id")
        .eq("user_id", c.user_id)
        .eq("source", "clickup")
        .eq("external_id", task)
        .maybeSingle();
      relevant = !!data;
    }
    if (relevant)
      after(() => receive(c, task, assignments(c.account_id, task, p)));
    return Response.json({ ok: true });
  } catch {
    return failure(400);
  }
}
