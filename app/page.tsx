import { headers } from "next/headers";
import { configured } from "../lib/server";
import Planner from "./planner";
export default async function Home() {
  const host = (await headers()).get("host") || "";
  const demo =
    process.env.TAGINBOX_DEMO === "true" &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    !configured;
  return <Planner demo={demo} configured={configured} />;
}
