import type { Task } from "../planner";
export const sources = ["github", "clickup"] as const;
export type Source = (typeof sources)[number];
export type TagEvent = {
  key: string;
  kind:
    "mention" | "assignment" | "review" | "approved" | "changes" | "feedback";
  actor: string | null;
  url: string;
  excerpt: string;
  at: string;
  ignored?: boolean;
};
export type SourceItem = {
  title: string;
  priority: Task["priority"];
  due: string | null;
  place: string;
  status: string;
  closed: boolean;
  pr?: boolean;
  pending?: boolean;
  diff?: string;
};
export type Loaded = {
  externalId: string;
  item: SourceItem;
  events: TagEvent[];
};
export type Token = { access: string; refresh?: string; expires?: number };
export type Hook = { id: string; team: string; secret: string };
export type Context = {
  access: string;
  me: { id: string; login: string };
  zone: string;
  /** Tags older than this are left out. */
  since: Date;
};
/** `known` is what discovery already fetched, so loading does not ask for it again. */
export type Ref = { id: string; known?: unknown };
export interface Connector {
  configured(): boolean;
  authorizeUrl(state: string, redirect: string): string;
  exchange(code: string, redirect: string): Promise<Token>;
  refresh?(token: Token): Promise<Token>;
  account(access: string): Promise<{ id: string; login: string }>;
  /** Items changed after `from`, and where the next search starts. */
  discover(ctx: Context, from: Date): Promise<{ refs: Ref[]; cursor: Date }>;
  /** Null when this user cannot open the item. */
  load(ctx: Context, ref: Ref): Promise<Loaded | null>;
  revoke(access: string, hooks: Hook[]): Promise<void>;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public limited: boolean,
    public retryAt = Date.now() + 60000,
  ) {
    super("Source API answered " + status);
  }
}
export async function request(url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (res.ok) return res;
  throw new ApiError(
    res.status,
    res.status === 429 ||
      (res.status === 403 &&
        (res.headers.get("x-ratelimit-remaining") === "0" ||
          res.headers.has("retry-after"))),
    Math.max(
      Date.now() + 1000,
      Number(res.headers.get("x-ratelimit-reset")) * 1000,
      Date.now() + 1000 * Number(res.headers.get("retry-after") || 60),
    ),
  );
}
export const unavailable = (e: unknown) =>
  e instanceof ApiError &&
  !e.limited &&
  [403, 404, 410, 451].includes(e.status);
/** Drops code and quoted replies, where an @name is not addressed to anyone. */
export const spoken = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/^\s*>.*$/gm, " ");
export function excerpt(text: string | null | undefined) {
  const clean = spoken(text || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*~|]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > 240 ? clean.slice(0, 239).trimEnd() + "…" : clean;
}
