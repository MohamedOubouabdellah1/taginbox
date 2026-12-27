import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
it("enforces the migration against anonymous and two authenticated roles", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    id = crypto.randomUUID();
  try {
    await db.exec(`create role anon; create role authenticated;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 insert into auth.users values ('${a}'),('${b}');`);
    await db.exec(readFileSync("supabase/migrations/0001_planner.sql", "utf8"));
    await db.exec("set role anon");
    await expect(db.query("select * from todos")).rejects.toThrow(
      /permission denied/,
    );
    const login = (u: string) =>
      db.exec(`set role authenticated; set request.jwt.claim.sub='${u}'`);
    await login(a);
    const add = (u: string) =>
      db.exec(
        `insert into todos(user_id,id,title,priority,anchor,rank) values ('${u}','${id}','Private','normal',current_date,1)`,
      );
    await add(a);
    await db.exec(
      "insert into profiles(lang,theme,zone,first) values ('en','system','UTC',1)",
    );
    await expect(db.exec(`update todos set user_id='${b}'`)).rejects.toThrow(
      /row-level security/,
    );
    await login(b);
    for (const table of ["todos", "profiles"]) {
      expect((await db.query("select * from " + table)).rows).toHaveLength(0);
      expect(
        (await db.query("update " + table + " set user_id=user_id returning *"))
          .rows,
      ).toHaveLength(0);
      expect(
        (await db.query("delete from " + table + " returning *")).rows,
      ).toHaveLength(0);
    }
    await expect(add(a)).rejects.toThrow(/row-level security/);
    await add(b);
    await login(a);
    expect((await db.query("select user_id from todos")).rows).toEqual([
      { user_id: a },
    ]);
    await db.exec(`reset role;delete from auth.users where id='${a}'`);
    expect((await db.query("select user_id from todos")).rows).toEqual([
      { user_id: b },
    ]);
    expect((await db.query("select * from profiles")).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 30000);
