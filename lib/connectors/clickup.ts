import { day, priorities } from "../planner";
import {
  request,
  excerpt,
  unavailable,
  type Connector,
  type Hook,
  type TagEvent,
} from "./types";
const api = "https://api.clickup.com/api/v2";
/** One comment request per task, against ClickUp's 100 requests a minute. */
const budget = 60;
type User = { id: number | string; username?: string | null } | null;
type Comment = {
  id: string | number;
  comment?: { type?: string; text?: string; user?: User }[];
  comment_text?: string;
  user?: User;
  date: string;
  reply_count?: number | string;
};
type Task = {
  id: string;
  name: string;
  url: string;
  text_content?: string | null;
  description?: string | null;
  date_created: string;
  date_updated: string;
  due_date?: string | null;
  priority?: { priority?: string } | null;
  status?: { status: string; type?: string };
  list?: { name?: string };
  creator?: User;
  assignees?: User[];
};
/** ClickUp takes personal tokens bare, and OAuth tokens as Bearer. */
export const authorization = (access: string) =>
  access.startsWith("pk_") ? access : "Bearer " + access;
const call = (access: string, path: string, init: RequestInit = {}) =>
  request(api + path, {
    ...init,
    headers: {
      Authorization: authorization(access),
      "Content-Type": "application/json",
    },
  });
export const get = async (access: string, path: string) =>
  (await call(access, path)).json();
export function collect(
  me: { id: string; login: string },
  task: Task,
  comments: Comment[],
): TagEvent[] {
  const mine = (u?: User) => !!u && String(u.id) === me.id;
  const events: TagEvent[] = [];
  const text = task.text_content || task.description || "";
  const iso = (ms: string) => new Date(Number(ms)).toISOString();
  // The API does not say who assigned a task or when; the webhook does. A task
  // the user created and assigned to themselves is not a tag.
  if (task.assignees?.some(mine))
    events.push({
      key: "assigned",
      kind: "assignment",
      actor: null,
      url: task.url,
      excerpt: excerpt(text),
      at: iso(task.date_updated),
      ignored: mine(task.creator),
    });
  if (
    me.login &&
    text.toLowerCase().includes("@" + me.login.toLowerCase()) &&
    !mine(task.creator)
  )
    events.push({
      key: "body",
      kind: "mention",
      actor: task.creator?.username ?? null,
      url: task.url,
      excerpt: excerpt(text),
      at: iso(task.date_created),
    });
  for (const c of comments)
    if (
      !mine(c.user) &&
      c.comment?.some((b) => b.type === "tag" && mine(b.user))
    )
      events.push({
        key: "comment-" + c.id,
        kind: "mention",
        actor: c.user?.username ?? null,
        url: `${task.url}?comment=${c.id}`,
        excerpt: excerpt(c.comment_text),
        at: iso(c.date),
      });
  return events;
}
export const clickup: Connector = {
  configured: () =>
    !!(process.env.CLICKUP_CLIENT_ID && process.env.CLICKUP_CLIENT_SECRET),
  authorizeUrl: (state, redirect) =>
    "https://app.clickup.com/api?" +
    new URLSearchParams({
      client_id: process.env.CLICKUP_CLIENT_ID!,
      redirect_uri: redirect,
      state,
    }),
  async exchange(code) {
    const res = await request(api + "/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.CLICKUP_CLIENT_ID,
        client_secret: process.env.CLICKUP_CLIENT_SECRET,
        code,
      }),
    });
    const data = await res.json();
    if (typeof data.access_token !== "string")
      throw Error("ClickUp sign-in refused");
    return { access: data.access_token };
  },
  async account(access) {
    const { user } = await get(access, "/user");
    return { id: String(user.id), login: user.username || user.email };
  },
  async discover(ctx, from) {
    const started = Date.now();
    const { teams } = await get(ctx.access, "/team");
    const found = new Map<string, Task>();
    for (const team of teams)
      for (const mine of [true, false])
        for (let page = 0; page < 5; page++) {
          const query = new URLSearchParams({
            page: String(page),
            order_by: "updated",
            reverse: "true",
            include_closed: "true",
            subtasks: "true",
            date_updated_gt: String(from.getTime()),
          });
          if (mine) query.append("assignees[]", ctx.me.id);
          const { tasks } = await get(
            ctx.access,
            `/team/${team.id}/task?${query}`,
          );
          for (const t of tasks) found.set(t.id, t);
          if (tasks.length < 100) break;
        }
    const ordered = [...found.values()].sort(
      (a, b) => Number(a.date_updated) - Number(b.date_updated),
    );
    const batch = ordered.slice(0, budget);
    return {
      refs: batch.map((t) => ({ id: t.id, known: t })),
      cursor: new Date(
        ordered.length > budget
          ? Number(batch.at(-1)!.date_updated)
          : Math.max(from.getTime(), started - 120000),
      ),
    };
  },
  async load(ctx, ref) {
    if (!/^\w+$/.test(ref.id)) return null;
    try {
      const task =
        (ref.known as Task) ?? (await get(ctx.access, "/task/" + ref.id));
      const { comments }: { comments: Comment[] } = await get(
        ctx.access,
        `/task/${task.id}/comment`,
      );
      const threads = comments
        .filter((c) => Number(c.reply_count) > 0)
        .slice(0, 5);
      const replies = await Promise.all(
        threads.map((c) => get(ctx.access, `/comment/${c.id}/reply`)),
      );
      const name = task.priority?.priority;
      return {
        externalId: task.id,
        item: {
          title: task.name.trim() || task.id,
          priority: priorities.find((p) => p === name) ?? "normal",
          due: task.due_date ? day(ctx.zone, Number(task.due_date)) : null,
          place: task.list?.name || "ClickUp",
          status: task.status?.status || "",
          closed: ["closed", "done"].includes(task.status?.type || ""),
        },
        events: collect(ctx.me, task, [
          ...comments,
          ...replies.flatMap((r) => r.comments as Comment[]),
        ]),
      };
    } catch (e) {
      if (unavailable(e)) return null;
      throw e;
    }
  },
  async revoke(access, hooks) {
    for (const h of hooks)
      await call(access, "/webhook/" + h.id, { method: "DELETE" });
  },
};
export const hookEvents = [
  "taskCommentPosted",
  "taskCommentUpdated",
  "taskAssigneeUpdated",
  "taskStatusUpdated",
  "taskDueDateUpdated",
  "taskPriorityUpdated",
];
/** Returns one live webhook per workspace, replacing any that ClickUp suspended. */
export async function ensureHooks(
  access: string,
  endpoint: string,
  current: Hook[],
): Promise<Hook[]> {
  const { teams } = await get(access, "/team");
  const result: Hook[] = [];
  for (const team of teams) {
    const { webhooks } = await get(access, `/team/${team.id}/webhook`);
    const ours = webhooks.filter(
      (w: { endpoint: string }) => w.endpoint === endpoint,
    );
    const alive = current.find((h) =>
      ours.some(
        (w: { id: string; health?: { status?: string } }) =>
          w.id === h.id && (w.health?.status ?? "active") === "active",
      ),
    );
    for (const w of ours)
      if (w.id !== alive?.id)
        await call(access, "/webhook/" + w.id, { method: "DELETE" });
    if (alive) result.push(alive);
    else {
      const made = await (
        await call(access, `/team/${team.id}/webhook`, {
          method: "POST",
          body: JSON.stringify({ endpoint, events: hookEvents }),
        })
      ).json();
      result.push({
        id: made.id,
        team: String(team.id),
        secret: made.webhook.secret,
      });
    }
  }
  return result;
}
type History = {
  id: string;
  field?: string;
  date?: string;
  user?: User;
  after?: unknown;
};
/** Who assigned the task, which only the webhook tells. */
export function assignments(
  me: string,
  task: string,
  payload: { event?: string; history_items?: History[] },
): TagEvent[] {
  if (payload.event !== "taskAssigneeUpdated") return [];
  const url = "https://app.clickup.com/t/" + task;
  const events = (payload.history_items ?? [])
    .filter(
      (h) => h.field === "assignee_add" && String((h.after as User)?.id) === me,
    )
    .map((h) => ({
      key: "assigned-" + h.id,
      kind: "assignment" as const,
      actor: h.user?.username ?? null,
      url,
      excerpt: "",
      at: new Date(Number(h.date) || Date.now()).toISOString(),
      ignored: String(h.user?.id) === me,
    }));
  // Marks the anonymous assignment seen by the catch-up as already handled.
  return events.length
    ? [...events, { ...events[0], key: "assigned", ignored: true }]
    : [];
}
