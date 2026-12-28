import { after } from "next/server";
import { admin, failure } from "../../../../lib/server";
import { signed } from "../../../../lib/secrets";
import { handles } from "../../../../lib/connectors/github";
import { available, receive, type Connection } from "../../../../lib/sync";
export const maxDuration = 60;
type User = { login?: string } | null;
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  if (
    !signed(
      raw,
      process.env.GITHUB_WEBHOOK_SECRET || "",
      signature?.replace(/^sha256=/, "") ?? null,
    )
  )
    return failure(401);
  if (!available()) return failure();
  try {
    const p = JSON.parse(raw);
    const subject = p.issue ?? p.pull_request;
    if (!subject?.number || !p.repository?.full_name)
      return Response.json({ ok: true });
    const id = `${p.repository.full_name}#${subject.number}`;
    const people: User[] = [
      p.pull_request?.user,
      ...(subject.assignees ?? []),
      ...(subject.requested_reviewers ?? []),
      p.assignee,
      p.requested_reviewer,
    ];
    const logins = new Set([
      ...[subject.body, p.comment?.body, p.review?.body].flatMap(handles),
      ...people.flatMap((u) => (u?.login ? [u.login.toLowerCase()] : [])),
    ]);
    const db = () =>
      admin()
        .from("connections")
        .select()
        .eq("source", "github")
        .eq("status", "active");
    const { data: tracking, error } = await admin()
      .from("todos")
      .select("user_id")
      .eq("source", "github")
      .eq("external_id", id);
    if (error) return failure();
    const [named, following] = await Promise.all([
      db().in("login_key", [...logins].slice(0, 100)),
      db().in(
        "user_id",
        tracking.map((t) => t.user_id),
      ),
    ]);
    if (named.error || following.error) return failure();
    const targets = new Map(
      [...named.data, ...following.data].map((c) => [c.id, c as Connection]),
    );
    after(() => Promise.all([...targets.values()].map((c) => receive(c, id))));
    return Response.json({ ok: true });
  } catch {
    return failure(400);
  }
}
