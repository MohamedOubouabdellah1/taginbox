import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { admin, client, origin } from "../../../../../lib/server";
import { same, seal } from "../../../../../lib/secrets";
import { sources } from "../../../../../lib/connectors/types";
import { available, connectors, sync } from "../../../../../lib/sync";
export const maxDuration = 300;
const back = (result: string) =>
  Response.redirect(`${origin}/?connections=${result}`, 303);
export async function GET(
  req: Request,
  { params }: { params: Promise<{ source: string }> },
) {
  try {
    const source = z.enum(sources).parse((await params).source);
    const query = new URL(req.url).searchParams;
    const jar = await cookies();
    const expected = jar.get("ti-o")?.value;
    jar.delete({ name: "ti-o", path: "/api/connect" });
    const user = await (await client()).restore();
    const state = query.get("state");
    if (
      !user ||
      !expected ||
      !state ||
      !same(state, expected) ||
      !state.startsWith(user.id + ".") ||
      !available(source)
    )
      return back("failed");
    const code = z.string().min(1).max(2048).parse(query.get("code"));
    const connector = connectors[source];
    const token = await connector.exchange(
      code,
      `${origin}/api/connect/${source}/callback`,
    );
    const account = await connector.account(token.access);
    const db = () => admin().from("connections");
    const { data: old, error } = await db()
      .select("id,account_id")
      .eq("user_id", user.id)
      .eq("source", source)
      .maybeSingle();
    if (error) throw error;
    const fields = {
      account_id: account.id,
      login: account.login,
      token: seal(JSON.stringify(token)),
      status: "active",
    };
    let id = old?.id;
    if (old && old.account_id === account.id) {
      const { error } = await db().update(fields).eq("id", old.id);
      if (error) throw error;
    } else {
      if (old) await db().delete().eq("id", old.id);
      const { data, error } = await db()
        .insert({ ...fields, user_id: user.id, source })
        .select("id")
        .single();
      if (error) throw error;
      id = data.id;
    }
    after(() => sync(id));
    return back("connected");
  } catch {
    return back("failed");
  }
}
