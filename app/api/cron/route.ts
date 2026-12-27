import { admin, failure } from "../../../lib/server";
import { same } from "../../../lib/secrets";
import { available, sync } from "../../../lib/sync";
export const maxDuration = 300;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !same(req.headers.get("authorization") || "", "Bearer " + secret)
  )
    return failure(401);
  if (!available("github") && !available("clickup"))
    return Response.json({ synced: 0 });
  const started = Date.now();
  const { data, error } = await admin()
    .from("connections")
    .select("id,source")
    .eq("status", "active")
    .order("synced_at", { nullsFirst: true })
    .limit(100);
  if (error) return failure();
  const queue = data.filter((c) => available(c.source));
  let synced = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && Date.now() - started < 120000)
        if (await sync(queue.shift()!.id)) synced++;
    }),
  );
  return Response.json({ synced });
}
