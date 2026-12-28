import { it, expect, vi, afterEach } from "vitest";
import {
  active,
  dates,
  newest,
  sprintName,
  matches,
  selected,
} from "../lib/inbox";
import { selection, type Settings } from "../lib/planner";
import { examples, demoBoard } from "../lib/demo";
import { github, collect } from "../lib/connectors/github";
import { sprints } from "../lib/connectors/sprints";
import { refresh } from "../lib/refresh";
const p: Settings = { zone: "UTC", lang: "en", first: 1, theme: "system" };
const now = Date.parse("2026-03-29T22:00:00Z");
const at = "2026-03-29T21:59:59Z";
const task = examples(p)[0];
const origin = { ...task.origin!, taggedAt: at };
const board = demoBoard(p);
const prefs = selection.parse({});
const ctx = {
  me: { login: "alex", id: "example" },
  zone: "UTC",
  access: "fixture",
  since: new Date(now),
};
afterEach(() => {
  vi.unstubAllGlobals();
});
it("uses local midnight even on the short DST day", () => {
  const t = { ...task, origin };
  expect(dates("Europe/Paris", now, t)).toEqual({ today: false, late: 1 });
  expect(dates("America/Toronto", now, t)).toEqual({ today: true, late: 0 });
  for (const patch of [
    { completed: at },
    { wake: "2026-04-01T00:00:00Z" },
    { origin: { ...origin, reason: "approved" as const } },
  ])
    expect(dates("Europe/Paris", now, { ...t, ...patch }).late).toBe(0);
});
it("combines tag and due dates and excludes closed or undated sprint work from overdue", () => {
  const ticket = { ...board.tasks[0], due: "2026-03-26" };
  expect(dates("UTC", now, ticket).late).toBe(3);
  expect(dates("UTC", now, { ...ticket, closed: true }).late).toBe(0);
  expect(dates("UTC", now, { ...ticket, due: null }).late).toBe(0);
  expect(
    dates("UTC", now, {
      ...task,
      source: "clickup",
      origin: { ...origin, reason: "mention", due: ticket.due },
    }),
  ).toEqual({ today: true, late: 3 });
  expect(
    dates("Europe/Paris", now, {
      ...task,
      source: "clickup",
      origin: { ...origin, reason: "mention", due: "2026-03-30" },
    }),
  ).toEqual({ today: true, late: 1 });
});
it("discovers irregular sprint names by folder or list and prefers dates then natural numbers", () => {
  expect(sprintName("Round 1", "SPRINTS")).toBe(true);
  expect(sprintName("Atlas Sprint")).toBe(true);
  expect(sprintName("Round 1", "Studio")).toBe(false);
  const lists = ["Sprint V2 -1", "Sprint V2-10", "Sprint V2-6"].map((name) => ({
    ...board.lists[0],
    name,
  }));
  expect(selected(lists.sort(newest), prefs)[0].name).toBe("Sprint V2-10");
  lists[2].date = 100;
  expect(lists.sort(newest)[0].date).toBe(100);
  expect(matches(board.tasks[0], prefs)).toBe(true);
  expect(matches(board.tasks[0], { ...prefs, who: "free" })).toBe(false);
});
it("reads every page including closed subtasks, merges statuses and filters locally", async () => {
  const fetcher = vi.fn(async (url: string) => {
    const list = { id: "sample", name: "Sprint 01" };
    const raw = {
      id: "sub",
      name: "Map",
      status: { status: "Done", type: "closed" },
      assignees: [],
      tags: [],
      parent: "map",
      date_updated: String(now),
    };
    const value = url.endsWith("/team")
      ? { teams: [{ id: "team" }] }
      : url.endsWith("/space")
        ? { spaces: [{ id: "space", name: "Studio" }] }
        : url.endsWith("/folder")
          ? { folders: [] }
          : url.endsWith("/list")
            ? { lists: [list] }
            : url.endsWith("/sample")
              ? { statuses: [{ status: "DONE" }, { status: "done" }] }
              : url.endsWith("page=0")
                ? {
                    tasks: [
                      { ...raw, id: "first", status: { status: "Open" } },
                    ],
                    last_page: false,
                  }
                : { tasks: [raw], last_page: true };
    return Response.json(value);
  });
  vi.stubGlobal("fetch", fetcher);
  const result = await sprints(ctx, {
    ...prefs,
    statuses: ["done", "queued"],
    who: "free",
  });
  expect(result.lists[0].statuses).toEqual(["done", "open"]);
  expect(result.tasks).toMatchObject([
    { title: "Map", parent: "map", closed: true },
  ]);
  expect(fetcher.mock.calls.at(-1)?.[0]).toContain(
    "include_closed=true&subtasks=true&include_timl=true&page=1",
  );
});
const issue = {
  title: "Map",
  body: "",
  user: ctx.me,
  number: 3,
  repository_url: "https://api.github.com/repos/demo/maps",
  html_url: "https://github.com/demo/maps/pull/3",
  state: "open",
  created_at: at,
  updated_at: at,
  assignees: [],
  pull_request: {},
};
const peer = { login: "nova" };
const pull = { merged: false, draft: false, requested_reviewers: [ctx.me] };
it("captures reviews and exact inline links without a mention and excludes self", () => {
  const reviews = ["APPROVED", "changes_requested", "commented"].map(
    (state, id) => ({
      id,
      state,
      event: "reviewed",
      body: "Notes",
      submitted_at: at,
      user: peer,
    }),
  );
  const link = issue.html_url + "#discussion_r4";
  const events = collect(
    "alex",
    issue,
    pull,
    [...reviews, { ...reviews[0], user: ctx.me }],
    [{ id: 4, user: peer, body: "Here", html_url: link, created_at: at }],
  );
  expect(events.map((e) => e.kind)).toEqual([
    "approved",
    "changes",
    "feedback",
    "feedback",
  ]);
  expect(events.at(-1)?.url).toBe(link);
});
it("searches pending reviews without a cutoff and retires a request after submission", async () => {
  const mock = vi.fn(async (url: string) =>
    Response.json(
      url.includes("/search/")
        ? { items: [], total_count: 0 }
        : url.includes("/timeline") || url.includes("/comments")
          ? []
          : url.includes("/pulls/")
            ? { ...pull, requested_reviewers: [] }
            : issue,
    ),
  );
  vi.stubGlobal("fetch", mock);
  await github.discover(ctx, ctx.since);
  const searches = mock.mock.calls.map(([url]) =>
    new URL(url).searchParams.get("q"),
  );
  expect(searches).toContain("is:pr is:open review-requested:alex");
  expect(searches.some((q) => q?.includes("author:alex"))).toBe(true);
  const loaded = await github.load(ctx, { id: "demo/maps#3" });
  expect(loaded?.item.pending).toBe(false);
  expect(active({ ...task, origin: { ...origin, ...loaded!.item } }, now)).toBe(
    false,
  );
  expect(active({ ...task, origin: { ...origin, closed: true } }, now)).toBe(
    false,
  );
});
it("forces recent connections, preserves locks and rate limits and isolates failures", async () => {
  const row = {
    id: "a",
    source: "github" as const,
    status: "active",
    synced_at: new Date().toISOString(),
    retry_at: null,
  };
  const run = vi.fn(async (id: string) => {
    if (id === "b") throw Error();
    return { state: "ok" as const, count: 2 };
  });
  expect(await refresh([row], false, run)).toMatchObject([{ state: "recent" }]);
  expect(
    await refresh(
      [{ ...row, retry_at: new Date(Date.now() + 50000).toISOString() }],
      true,
      run,
    ),
  ).toMatchObject([{ state: "limited" }]);
  expect(run).not.toHaveBeenCalled();
  expect(
    await refresh([row, { ...row, id: "b", source: "clickup" }], true, run),
  ).toMatchObject([{ state: "ok", count: 2 }, { state: "failed" }]);
  expect(
    await refresh([row], true, async () => ({ state: "busy" })),
  ).toMatchObject([{ state: "busy" }]);
});
