import { admin, origin } from "./server";
import { seal, unseal } from "./secrets";
import { day } from "./planner";
import { github } from "./connectors/github";
import { clickup, ensureHooks } from "./connectors/clickup";
import {
  ApiError,
  type Connector,
  type Context,
  type Hook,
  type Ref,
  type Source,
  type TagEvent,
  type Token,
} from "./connectors/types";
export const connectors: Record<Source, Connector> = { github, clickup };
export const importDays = 14;
export type Connection = {
  id: string;
  user_id: string;
  source: Source;
  account_id: string;
  login: string;
  token: string;
  hooks: Hook[];
  created_at: string;
  cursor: string | null;
  inbox_backfilled: boolean;
  retry_at: string | null;
};
/** Personal tokens need no registered app, so storing tokens safely is the only requirement. */
export const available = () =>
  !!(process.env.SUPABASE_SECRET_KEY && process.env.TOKEN_ENCRYPTION_KEY);
/** Stores a verified token and returns the connection's id. Throws when the source refuses it. */
export async function connect(userId: string, source: Source, token: Token) {
  const account = await connectors[source].account(token.access);
  const db = () => admin().from("connections");
  const { data: old, error } = await db()
    .select("id,account_id")
    .eq("user_id", userId)
    .eq("source", source)
    .maybeSingle();
  if (error) throw error;
  const fields = {
    account_id: account.id,
    login: account.login,
    token: seal(JSON.stringify(token)),
    status: "active",
    inbox_backfilled: false,
  };
  if (old && old.account_id === account.id) {
    const { error } = await db().update(fields).eq("id", old.id);
    if (error) throw error;
    return old.id as string;
  }
  if (old) {
    const { error } = await db().delete().eq("id", old.id);
    if (error) throw error;
  }
  const { data, error: refused } = await db()
    .insert({ ...fields, user_id: userId, source })
    .select("id")
    .single();
  if (refused) throw refused;
  return data.id as string;
}
async function access(c: Connection) {
  const token: Token = JSON.parse(unseal(c.token));
  const connector = connectors[c.source];
  if (
    !connector.refresh ||
    !token.refresh ||
    !token.expires ||
    token.expires > Date.now() + 300000
  )
    return token.access;
  const db = admin().from("connections");
  try {
    const next = await connector.refresh(token);
    const { error } = await db
      .update({ token: seal(JSON.stringify(next)) })
      .eq("id", c.id);
    if (error) throw error;
    return next.access;
  } catch (e) {
    // A refresh token works once: another request may have just used it and stored its successor.
    const { data } = await admin()
      .from("connections")
      .select("token")
      .eq("id", c.id)
      .maybeSingle();
    if (data && data.token !== c.token)
      return (JSON.parse(unseal(data.token)) as Token).access;
    if (e instanceof ApiError && (e.limited || e.status >= 500)) throw e;
    throw new ApiError(401, false);
  }
}
export async function context(c: Connection): Promise<Context> {
  const { data } = await admin()
    .from("profiles")
    .select("zone")
    .eq("user_id", c.user_id)
    .maybeSingle();
  return {
    access: await access(c),
    me: { id: c.account_id, login: c.login },
    zone: data?.zone || "UTC",
    since: new Date(Date.parse(c.created_at) - importDays * 86400000),
  };
}
async function ingest(
  c: Connection,
  ctx: Context,
  ref: Ref,
  extra: TagEvent[] = [],
  tracked?: Set<string>,
) {
  const loaded = await connectors[c.source].load(ctx, ref);
  if (!loaded) {
    if (tracked) return "unavailable";
    return;
  }
  const { externalId, item } = loaded;
  const events = [...extra, ...loaded.events]
    .filter(
      (e) => e.kind === "review" || Date.parse(e.at) >= ctx.since.getTime(),
    )
    .map((e) => ({
      ...e,
      // Tags from before the connection on finished work are history, not something to do.
      ignored:
        e.ignored ||
        (item.closed && e.at < new Date(c.created_at).toISOString()),
    }));
  if (!events.length && tracked && !tracked.has(externalId)) return;
  const { data, error } = await admin().rpc("ingest_tags", {
    p_user: c.user_id,
    p_source: c.source,
    p_external: externalId,
    p_today: day(ctx.zone),
    p_item: item,
    p_events: events,
  });
  if (error) throw Error("Could not store tags: " + error.code);
  return data === true;
}
export async function failed(c: Connection, e: unknown) {
  const state =
    e instanceof ApiError
      ? e.limited
        ? "limited"
        : e.status === 401
          ? "expired"
          : "failed"
      : "failed";
  if (e instanceof ApiError && state !== "failed")
    await admin()
      .from("connections")
      .update(
        e.limited
          ? { retry_at: new Date(e.retryAt).toISOString() }
          : { status: "expired" },
      )
      .eq("id", c.id)
      .eq("token", c.token);
  return state;
}
export async function receive(c: Connection, id: string, extra?: TagEvent[]) {
  try {
    await ingest(c, await context(c), { id }, extra);
  } catch (e) {
    await failed(c, e);
  }
}
async function keepHooks(c: Connection, ctx: Context) {
  if (c.source !== "clickup" || !origin.startsWith("https:")) return;
  try {
    const current = c.hooks.map((h) => ({ ...h, secret: unseal(h.secret) }));
    const hooks = await ensureHooks(
      ctx.access,
      `${origin}/api/webhooks/clickup?c=${c.id}`,
      current,
    );
    const changed =
      hooks.map((h) => h.id).join() !== current.map((h) => h.id).join();
    if (changed)
      await admin()
        .from("connections")
        .update({
          hooks: hooks.map((h) => ({ ...h, secret: seal(h.secret) })),
        })
        .eq("id", c.id);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.limited)) throw e;
    console.error("webhook setup failed");
  }
}
export async function sync(id: string) {
  return (await runSync(id)).state === "ok";
}
export async function runSync(id: string): Promise<import("./refresh").Result> {
  const stamp = new Date().toISOString();
  const stale = new Date(Date.now() - 360000).toISOString();
  const { data, error } = await admin()
    .from("connections")
    .update({ syncing_at: stamp })
    .or(`retry_at.is.null,retry_at.lte."${stamp}"`)
    .eq("id", id)
    .eq("status", "active")
    .or(`syncing_at.is.null,syncing_at.lt."${stale}"`)
    .select()
    .maybeSingle();
  const c = data as Connection | null;
  if (!c) return { state: error ? "failed" : "busy" };
  let count = 0;
  let unavailable = false;
  let done = {};
  try {
    const ctx = await context(c);
    await keepHooks(c, ctx);
    const { refs, cursor } = await connectors[c.source].discover(
      ctx,
      c.cursor && (c.source !== "github" || c.inbox_backfilled)
        ? new Date(c.cursor)
        : ctx.since,
    );
    const ids = new Set(refs.map((r) => r.id));
    const tracked = new Set<string>();
    for (;;) {
      const { data: rows, error } = await admin()
        .from("todos")
        .select("external_id,origin,completed")
        .eq("user_id", c.user_id)
        .eq("source", c.source)
        .order("id")
        .range(tracked.size, tracked.size + 499);
      if (error) throw Error("Could not read todos: " + error.code);
      for (const r of rows) {
        tracked.add(r.external_id);
        if (
          c.source === "github" &&
          !r.completed &&
          !r.origin?.closed &&
          !ids.has(r.external_id) &&
          (r.origin?.pending ||
            (r.origin?.reason === "review" && r.origin.pending !== false) ||
            !c.inbox_backfilled)
        )
          refs.push({ id: r.external_id });
      }
      if (rows.length < 500) break;
    }
    for (let i = 0; i < refs.length; i += 5) {
      const results = await Promise.allSettled(
        refs.slice(i, i + 5).map((ref) => ingest(c, ctx, ref, [], tracked)),
      );
      for (const r of results)
        if (r.status === "rejected") throw r.reason;
        else if (r.value === "unavailable") unavailable = true;
        else if (r.value) count++;
    }
    const at = new Date().toISOString();
    done = {
      cursor: cursor.toISOString(),
      synced_at: at,
      inbox_backfilled: true,
    };
    if (unavailable) {
      done = { cursor: cursor.toISOString(), inbox_backfilled: true };
      return { state: "partial", count };
    }
    return { state: "ok", count, at };
  } catch (e) {
    return { state: await failed(c, e) };
  } finally {
    const { error, data } = await admin()
      .from("connections")
      .update({ ...done, syncing_at: null })
      .eq("id", id)
      .eq("syncing_at", stamp)
      .select("id")
      .maybeSingle();
    if (error || !data) throw Error("Sync state unavailable");
  }
}
