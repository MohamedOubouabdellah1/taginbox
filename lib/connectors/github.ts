import {
  request,
  excerpt,
  spoken,
  unavailable,
  type Connector,
  type Context,
  type TagEvent,
  type Token,
} from "./types";
const api = "https://api.github.com";
const page = 50;
type User = { login: string } | null;
type Issue = {
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  created_at: string;
  updated_at: string;
  repository_url: string;
  number: number;
  user: User;
  assignees: User[];
  pull_request?: object;
};
type Pull = {
  merged: boolean;
  additions?: number;
  deletions?: number;
  draft: boolean;
  requested_reviewers: User[];
};
type Entry = {
  id?: number;
  event?: string;
  state?: string;
  body?: string | null;
  html_url?: string;
  created_at?: string;
  submitted_at?: string;
  user?: User;
  actor?: User;
  assigner?: User;
  assignee?: User;
  requested_reviewer?: User;
  review_requester?: User;
};
export const handles = (text: string | null | undefined) =>
  Array.from(
    spoken(text || "").matchAll(
      /(?<![\w/`.-])@([a-z\d](?:[a-z\d]|-(?=[a-z\d]))*)(?![\w/-])/gi,
    ),
    (m) => m[1].toLowerCase(),
  );
const headers = (access: string) => ({
  Authorization: "Bearer " + access,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "TagInbox",
});
const get = (ctx: Context, path: string) =>
  request(api + path, { headers: headers(ctx.access) });
async function token(body: Record<string, string>): Promise<Token> {
  const res = await request("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      ...body,
    }),
  });
  const data = await res.json();
  // GitHub reports a refused code with a 200 answer.
  if (typeof data.access_token !== "string")
    throw Error("GitHub sign-in refused");
  return {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: data.expires_in && Date.now() + data.expires_in * 1000,
  };
}
async function pages(ctx: Context, path: string) {
  const result: Entry[] = [];
  for (let n = 1; ; n++) {
    const response = await get(ctx, path + "&per_page=100&page=" + n);
    result.push(...(await response.json()));
    if (!response.headers.get("link")?.includes('rel="next"')) return result;
  }
}
export function collect(
  login: string,
  issue: Issue,
  pull: Pull | null,
  entries: Entry[],
  lines: Entry[],
): TagEvent[] {
  const me = login.toLowerCase();
  const mine = (u?: User) => u?.login.toLowerCase() === me;
  const events: TagEvent[] = [];
  const add = (
    key: string,
    kind: TagEvent["kind"],
    by: User | undefined,
    at: string | undefined,
    url: string | undefined,
    text: string | null | undefined,
  ) => {
    if (!mine(by) && at)
      events.push({
        key,
        kind,
        actor: by?.login ?? null,
        url: url || issue.html_url,
        excerpt: excerpt(text),
        at,
      });
  };
  if (handles(issue.body).includes(me))
    add("body", "mention", issue.user, issue.created_at, "", issue.body);
  const authored = pull && mine(issue.user);
  for (const e of entries) {
    if (
      e.event === "assigned" &&
      mine(e.assignee) &&
      issue.assignees.some(mine)
    )
      add(
        "assigned-" + e.id,
        "assignment",
        e.assigner ?? e.actor,
        e.created_at,
        "",
        issue.body,
      );
    else if (
      e.event === "review_requested" &&
      mine(e.requested_reviewer) &&
      pull?.requested_reviewers.some(mine)
    )
      add(
        "requested-" + e.id,
        "review",
        e.review_requester ?? e.actor,
        e.created_at,
        "",
        issue.body,
      );
    else if (authored && e.event === "commented")
      add(
        "discussion-" + e.id,
        "feedback",
        e.user ?? e.actor,
        e.created_at,
        e.html_url,
        e.body,
      );
    else if (
      authored &&
      e.event === "reviewed" &&
      e.state?.toLowerCase() !== "dismissed"
    ) {
      const state = e.state?.toLowerCase();
      if (state === "approved" || state === "changes_requested" || e.body)
        add(
          "feedback-" + e.id,
          state === "approved"
            ? "approved"
            : state === "changes_requested"
              ? "changes"
              : "feedback",
          e.user ?? e.actor,
          e.submitted_at ?? e.created_at,
          e.html_url || issue.html_url + "#pullrequestreview-" + e.id,
          e.body,
        );
    } else if (
      (e.event === "commented" || e.event === "reviewed") &&
      handles(e.body).includes(me)
    )
      add(
        e.event + "-" + e.id,
        "mention",
        e.user ?? e.actor,
        e.created_at ?? e.submitted_at,
        e.html_url,
        e.body,
      );
  }
  for (const e of lines)
    if (authored || handles(e.body).includes(me))
      add(
        (authored ? "inline-" : "line-") + e.id,
        authored ? "feedback" : "mention",
        e.user,
        e.created_at,
        e.html_url,
        e.body,
      );
  return events;
}
export const github: Connector = {
  configured: () =>
    !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
  authorizeUrl(state, redirect) {
    const query = new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID!,
      redirect_uri: redirect,
      state,
    });
    // A GitHub App carries its own read-only permissions. A classic OAuth App has
    // no read-only scope for private repositories, so it must ask for "repo".
    if (!process.env.GITHUB_APP_SLUG) query.set("scope", "repo");
    return "https://github.com/login/oauth/authorize?" + query;
  },
  exchange: (code, redirect) => token({ code, redirect_uri: redirect }),
  refresh: (old) =>
    token({ grant_type: "refresh_token", refresh_token: old.refresh! }),
  async account(access) {
    const user = await (
      await request(api + "/user", { headers: headers(access) })
    ).json();
    return { id: String(user.id), login: user.login };
  },
  async discover(ctx, from) {
    const started = Date.now();
    const after = from.toISOString().slice(0, 19) + "Z";
    const me = ctx.me.login;
    const refs = new Set<string>();
    // The search index lags behind, so the next search overlaps this one.
    let cursor = started - 600000;
    for (const q of [
      `is:issue mentions:${me}`,
      `is:issue assignee:${me}`,
      `is:pr mentions:${me}`,
      `is:pr assignee:${me}`,
      `is:pr author:${me}`,
      `is:pr is:open review-requested:${me}`,
    ]) {
      const pending = q.includes("review-requested:");
      for (let n = 1; ; n++) {
        const query = new URLSearchParams({
          q: pending ? q : q + " updated:>=" + after,
          sort: "updated",
          order: "asc",
          per_page: String(page),
          page: String(n),
        });
        const data: {
          total_count: number;
          items: Issue[];
          incomplete_results: boolean;
        } = await (await get(ctx, "/search/issues?" + query)).json();
        if (data.incomplete_results) throw Error("Incomplete search");
        for (const i of data.items)
          refs.add(i.repository_url.split("/repos/")[1] + "#" + i.number);
        if (n * page >= data.total_count || !data.items.length) break;
        if (!pending) {
          cursor = Math.min(cursor, Date.parse(data.items.at(-1)!.updated_at));
          break;
        }
        if (n * page >= 1000) throw Error("Search limit");
      }
    }
    return {
      refs: Array.from(refs, (id) => ({ id })),
      cursor: new Date(Math.max(cursor, from.getTime())),
    };
  },
  async load(ctx, ref) {
    const parts = ref.id.match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
    if (!parts) return null;
    const [, repo, number] = parts;
    const path = `/repos/${repo}/issues/${number}`;
    try {
      const issue: Issue = await (await get(ctx, path)).json();
      const review = `/repos/${repo}/pulls/${number}`;
      const since = ctx.since.toISOString();
      const [entries, pull, lines] = await Promise.all([
        pages(ctx, path + "/timeline?"),
        issue.pull_request
          ? get(ctx, review).then((r) => r.json() as Promise<Pull>)
          : null,
        issue.pull_request
          ? pages(ctx, review + "/comments?since=" + since)
          : [],
      ]);
      const place = issue.repository_url.split("/repos/")[1];
      const events = collect(ctx.me.login, issue, pull, entries, lines);
      const pending =
        issue.state === "open" &&
        !!pull?.requested_reviewers.some(
          (u) => u?.login.toLowerCase() === ctx.me.login.toLowerCase(),
        );
      if (pending && !events.some((e) => e.kind === "review")) {
        // Some timelines omit the request. Use the PR creation date as a conservative fallback.
        events.push({
          kind: "review",
          key: "pending",
          actor: issue.user?.login ?? null,
          url: issue.html_url,
          excerpt: excerpt(issue.body),
          at: issue.created_at,
        });
      }
      return {
        externalId: place + "#" + issue.number,
        item: {
          title: issue.title,
          pr: !!pull,
          pending,
          diff:
            pull?.additions != null
              ? "+" + pull.additions + " −" + pull.deletions
              : undefined,
          priority: "normal",
          due: null,
          place,
          status: pull?.merged ? "merged" : pull?.draft ? "draft" : issue.state,
          closed: issue.state === "closed",
        },
        events,
      };
    } catch (e) {
      if (unavailable(e)) return null;
      throw e;
    }
  },
  async revoke(access) {
    // Only its owner can delete a personal token, on GitHub.
    if (/^(ghp_|github_pat_)/.test(access)) return;
    const id = process.env.GITHUB_CLIENT_ID;
    await request(`${api}/applications/${id}/token`, {
      method: "DELETE",
      headers: {
        ...headers(access),
        Authorization:
          "Basic " +
          Buffer.from(id + ":" + process.env.GITHUB_CLIENT_SECRET).toString(
            "base64",
          ),
      },
      body: JSON.stringify({ access_token: access }),
    });
  },
};
