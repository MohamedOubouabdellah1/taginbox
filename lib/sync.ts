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
async function context(c: Connection): Promise<Context> {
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
  if (!loaded) return;
  const { externalId, item } = loaded;
  const events = [...extra, ...loaded.events]
    .filter((e) => Date.parse(e.at) >= ctx.since.getTime())
    .map((e) => ({
      ...e,
      // Tags from before the connection on finished work are history, not something to do.
      ignored:
        e.ignored ||
        (item.closed && e.at < new Date(c.created_at).toISOString()),
    }));
  if (!events.length && tracked && !tracked.has(externalId)) return;
  const { error } = await admin().rpc("ingest_tags", {
    p_user: c.user_id,
    p_source: c.source,
    p_external: externalId,
    p_today: day(ctx.zone),
    p_item: item,
    p_events: events,
  });
  if (error) throw Error("Could not store tags: " + error.code);
}
async function failed(c: Connection, e: unknown) {
  if (e instanceof ApiError && e.status === 401)
    await admin()
      .from("connections")
      .update({ status: "expired" })
      .eq("id", c.id)
      .eq("token", c.token);
  console.error(
    "sync",
    c.source,
    c.id,
    e instanceof Error ? e.message : "failed",
  );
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
    console.error("webhook setup", c.id, e instanceof Error ? e.message : "");
  }
}
/** Catches up on whatever webhooks missed. Returns false when it failed or another run holds it. */
export async function sync(id: string) {
  const stale = new Date(Date.now() - 360000).toISOString();
  const { data } = await admin()
    .from("connections")
    .update({ syncing_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "active")
    .or(`syncing_at.is.null,syncing_at.lt."${stale}"`)
    .select()
    .maybeSingle();
  const c = data as Connection | null;
  if (!c) return false;
  let done = {};
  try {
    const ctx = await context(c);
    await keepHooks(c, ctx);
    const { refs, cursor } = await connectors[c.source].discover(
      ctx,
      c.cursor ? new Date(c.cursor) : ctx.since,
    );
    const tracked = new Set<string>();
    for (;;) {
      const { data: rows, error } = await admin()
        .from("todos")
        .select("external_id")
        .eq("user_id", c.user_id)
        .eq("source", c.source)
        .order("id")
        .range(tracked.size, tracked.size + 499);
      if (error) throw Error("Could not read todos: " + error.code);
      for (const r of rows) tracked.add(r.external_id);
      if (rows.length < 500) break;
    }
    for (let i = 0; i < refs.length; i += 5)
      await Promise.all(
        refs.slice(i, i + 5).map((ref) => ingest(c, ctx, ref, [], tracked)),
      );
    done = {
      cursor: cursor.toISOString(),
      synced_at: new Date().toISOString(),
    };
    return true;
  } catch (e) {
    await failed(c, e);
    return false;
  } finally {
    await admin()
      .from("connections")
      .update({ ...done, syncing_at: null })
      .eq("id", c.id);
  }
}
