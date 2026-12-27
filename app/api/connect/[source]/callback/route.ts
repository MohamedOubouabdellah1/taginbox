import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { client, origin } from "../../../../../lib/server";
import { same } from "../../../../../lib/secrets";
import { sources } from "../../../../../lib/connectors/types";
import { available, connect, connectors, sync } from "../../../../../lib/sync";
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
      !available() ||
      !connectors[source].configured()
    )
      return back("failed");
    const code = z.string().min(1).max(2048).parse(query.get("code"));
    const connector = connectors[source];
    const token = await connector.exchange(
      code,
      `${origin}/api/connect/${source}/callback`,
    );
    const id = await connect(user.id, source, token);
    after(() => sync(id));
    return back("connected");
  } catch {
    return back("failed");
  }
}
