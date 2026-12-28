import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
const db = new PGlite();
const a = crypto.randomUUID(),
  b = crypto.randomUUID();
const item = {
  title: "Totals are wrong",
  priority: "normal",
  due: null as string | null,
  place: "o/r",
  status: "open",
  closed: false,
};
const tag = (key: string, at: string, more = {}) => ({
  key,
  kind: "mention",
  actor: "sarah",
  url: "https://github.com/o/r/issues/1#" + key,
  excerpt: key,
  at,
  ...more,
});
async function ingest(events: object[], changes = {}, user = a, id = "o/r#1") {
  await db.exec("reset role; set role service_role");
  const { rows } = await db.query<{ ok: boolean }>(
    "select public.ingest_tags($1,'github',$2,'2026-12-27',$3,$4) ok",
    [user, id, JSON.stringify({ ...item, ...changes }), JSON.stringify(events)],
  );
  return rows[0].ok;
}
async function todos(user = a) {
  await db.exec("reset role");
  return (
    await db.query<any>(
      "select *, due::text due from public.todos where user_id=$1",
      [user],
    )
  ).rows;
}
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 insert into auth.users values ('${a}'),('${b}');`);
  for (const file of ["0001_planner", "0002_connections", "0003_inbox"])
    await db.exec(readFileSync(`supabase/migrations/${file}.sql`, "utf8"));
}, 30000);
afterAll(() => db.close());
it("creates one todo and ignores a replayed tag", async () => {
  expect(await ingest([tag("c1", "2026-12-20T10:00:00Z")])).toBe(true);
  expect(await ingest([tag("c1", "2026-12-20T10:00:00Z")])).toBe(false);
  const rows = await todos();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    version: 1,
    origin: { actor: "sarah", summary: "c1" },
  });
});
it("updates the same todo and reopens it only for a tag newer than its completion", async () => {
  await db.exec("update public.todos set completed='2026-12-22T00:00:00Z'");
  await ingest([tag("late", "2026-12-21T00:00:00Z")]);
  expect((await todos())[0].completed).not.toBeNull();
  await ingest([tag("c2", "2026-12-23T00:00:00Z")]);
  const rows = await todos();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    completed: null,
    version: 2,
    origin: { summary: "c2" },
  });
});
it("keeps the user's edits until the source itself changes, and marks closure", async () => {
  await db.exec(
    "update public.todos set title='Mine', due='2026-12-30', placement='later'",
  );
  await ingest([], { status: "closed", closed: true });
  expect((await todos())[0]).toMatchObject({
    title: "Mine",
    due: "2026-12-30",
    placement: "later",
    origin: { closed: true, summary: "c2" },
  });
  await ingest([], { title: "Renamed", due: "2027-01-05" });
  expect((await todos())[0]).toMatchObject({
    title: "Renamed",
    due: "2027-01-05",
    placement: "later",
  });
});
it("does not bring back a deleted todo without a new tag", async () => {
  await db.exec("delete from public.todos");
  expect(await ingest([tag("c2", "2026-12-23T00:00:00Z")])).toBe(false);
  expect(
    await ingest([tag("own", "2026-12-24T00:00:00Z", { ignored: true })]),
  ).toBe(false);
  expect(await todos()).toHaveLength(0);
  expect(await ingest([tag("c3", "2026-12-25T00:00:00Z")])).toBe(true);
});
it("keeps users apart and hides connections and the ingest function from them", async () => {
  await ingest([tag("c1", "2026-12-20T10:00:00Z")], {}, b);
  expect(await todos(b)).toHaveLength(1);
  await db.exec(`insert into public.connections(user_id,source,account_id,login,token) values('${a}','github','1','Alex','sealed');
 set role authenticated; set request.jwt.claim.sub='${b}'`);
  await expect(db.query("select * from public.connections")).rejects.toThrow(
    /permission denied/,
  );
  await expect(
    db.query(
      `select public.ingest_tags('${a}','github','x','2026-12-27','{}','[]')`,
    ),
  ).rejects.toThrow(/permission denied/);
  const seen = await db.query<any>("select distinct user_id from public.tags");
  expect(seen.rows).toEqual([{ user_id: b }]);
  await expect(db.query("delete from public.tags")).rejects.toThrow(
    /permission denied/,
  );
});
it("isolates sprint preferences and accepts the new review reasons", async () => {
  for (const kind of ["approved", "feedback", "changes"])
    expect(await ingest([tag(kind, "2026-12-26T00:00:00Z", { kind })])).toBe(
      true,
    );
  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${a}';
 insert into profiles(lang,theme,zone,first,inbox) values ('en','dark','UTC',1,'{"lists":["sample"]}');
 set request.jwt.claim.sub='${b}'`);
  expect((await db.query("select inbox from profiles")).rows).toEqual([]);
  expect(
    (await db.query("update profiles set inbox=null returning *")).rows,
  ).toEqual([]);
});

it("keeps the latest review when backfill discovers older feedback", async () => {
  await ingest(
    [tag("new", "2026-12-26T10:00:00Z", { kind: "approved" })],
    {},
    a,
    "demo/maps#8",
  );
  await ingest(
    [tag("old", "2026-12-20T10:00:00Z", { kind: "changes" })],
    {},
    a,
    "demo/maps#8",
  );
  expect(
    (await todos()).find((t) => t.external_id === "demo/maps#8").origin.reason,
  ).toBe("approved");
});
