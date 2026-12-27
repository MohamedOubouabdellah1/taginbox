import { client, origin, failure } from "../../../lib/server";
import { command, snapshot, type Task } from "../../../lib/planner";
export async function GET() {
  try {
    const { supabase, restore } = await client();
    const user = await restore();
    if (!user) return failure(401);
    const { data: prefs, error } = await supabase
      .from("profiles")
      .select()
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) return failure();
    const tasks: Task[] = [];
    for (;;) {
      const { data, error } = await supabase
        .from("todos")
        .select()
        .eq("user_id", user.id)
        .order("id")
        .range(tasks.length, tasks.length + 499);
      if (error) return failure();
      tasks.push(...data);
      if (data.length < 500) break;
    }
    return Response.json(
      {
        ...snapshot.parse({ tasks, prefs }),
        user: { id: user.id, email: user.email || "GitHub" },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return failure();
  }
}
export async function POST(req: Request) {
  if (req.headers.get("origin") !== origin) return failure(403);
  try {
    const parsed = command.safeParse(await req.json());
    if (!parsed.success) return failure(400);
    const c = parsed.data;
    const { supabase, restore, clear } = await client();
    const user = await restore();
    if (!user || req.headers.get("x-owner") !== user.id) return failure(401);
    if (c.op === "logout") {
      await supabase.auth.signOut({ scope: "local" });
      clear();
    } else if (c.op === "settings") {
      const { error } = await supabase
        .from("profiles")
        .upsert({ ...c.prefs, user_id: user.id });
      if (error) return failure();
    } else {
      const db = supabase.from("todos");
      const match = c.op === "delete" ? c : c.task;
      const changes =
        c.op === "delete"
          ? db.delete()
          : db.update({ ...c.task, version: c.task.version + 1 });
      const query =
        c.op === "save" && !match.version
          ? db.insert({ ...c.task, user_id: user.id, version: 1 })
          : changes
              .eq("user_id", user.id)
              .eq("id", match.id)
              .eq("version", match.version);
      const { data, error } = await query.select("id").maybeSingle();
      if (error || !data) return failure(409);
    }
    return Response.json({ ok: true });
  } catch {
    return failure();
  }
}
