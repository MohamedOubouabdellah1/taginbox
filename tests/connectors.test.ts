import { createHmac } from "node:crypto";
import { expect, it, vi } from "vitest";
import { collect as fromGithub, handles } from "../lib/connectors/github";
import {
  assignments,
  authorization,
  collect as fromClickup,
} from "../lib/connectors/clickup";
import { excerpt } from "../lib/connectors/types";
import { seal, signed, unseal } from "../lib/secrets";
const at = "2026-12-20T10:00:00Z";
const issue = {
  title: "Totals are wrong",
  body: "Hello",
  html_url: "https://github.com/o/r/issues/1",
  state: "open",
  created_at: at,
  updated_at: at,
  repository_url: "https://api.github.com/repos/o/r",
  number: 1,
  user: { login: "sarah" },
  assignees: [{ login: "Alex" }],
};
it("finds handles addressed to someone, not code, quotes, emails or longer names", () => {
  expect(handles("Hi @Alex, and (@sam-b).")).toEqual(["alex", "sam-b"]);
  expect(handles("`@alex` x@alex.com @alex-dev @org/alex\n> @alex")).toEqual([
    "alex-dev",
  ]);
  expect(handles("```\n@alex\n```")).toEqual([]);
});
it("collects GitHub mentions, assignments and pending reviews made by others", () => {
  const me = { login: "alex" },
    sarah = { login: "sarah" };
  const events = fromGithub(
    "Alex",
    issue,
    { merged: false, draft: false, requested_reviewers: [me] },
    [
      {
        id: 1,
        event: "commented",
        user: sarah,
        body: "@alex please check",
        html_url: issue.html_url + "#c1",
        created_at: at,
      },
      {
        id: 2,
        event: "commented",
        user: me,
        body: "@alex note to self",
        created_at: at,
      },
      { id: 3, event: "assigned", actor: sarah, assignee: me, created_at: at },
      { id: 4, event: "assigned", actor: me, assignee: me, created_at: at },
      {
        id: 5,
        event: "review_requested",
        review_requester: sarah,
        requested_reviewer: me,
        created_at: at,
      },
      {
        id: 6,
        event: "assigned",
        actor: sarah,
        assignee: sarah,
        created_at: at,
      },
    ],
    [
      {
        id: 7,
        user: sarah,
        body: "@alex rename",
        html_url: "https://x",
        created_at: at,
      },
    ],
  );
  expect(events.map((e) => [e.key, e.kind, e.actor])).toEqual([
    ["commented-1", "mention", "sarah"],
    ["assigned-3", "assignment", "sarah"],
    ["requested-5", "review", "sarah"],
    ["line-7", "mention", "sarah"],
  ]);
  expect(events[0]).toMatchObject({
    url: issue.html_url + "#c1",
    excerpt: "@alex please check",
  });
});
it("collects ClickUp tags by user id and ignores the user's own", () => {
  const ms = String(Date.parse(at));
  const task = {
    id: "abc",
    name: "Task",
    url: "https://app.clickup.com/t/abc",
    date_created: ms,
    date_updated: ms,
    creator: { id: 7, username: "Alex" },
    assignees: [{ id: 7 }],
  };
  const tag = [{ text: "Look " }, { type: "tag", user: { id: 7 } }];
  const events = fromClickup({ id: "7", login: "Alex" }, task, [
    {
      id: 1,
      comment: tag,
      comment_text: "Look @Alex",
      user: { id: 9, username: "Sarah" },
      date: ms,
    },
    { id: 2, comment: tag, user: { id: 7 }, date: ms },
    { id: 3, comment: [{ text: "Alex" }], user: { id: 9 }, date: ms },
  ]);
  expect(events.map((e) => [e.key, e.actor, !!e.ignored])).toEqual([
    ["assigned", null, true],
    ["comment-1", "Sarah", false],
  ]);
  expect(events[1].url).toBe(task.url + "?comment=1");
});
it("names who assigned a ClickUp task and marks the catch-up's copy as handled", () => {
  const payload = (by: number) => ({
    event: "taskAssigneeUpdated",
    history_items: [
      {
        id: "h1",
        field: "assignee_add",
        date: "1766224800000",
        user: { id: by, username: "Sarah" },
        after: { id: 7 },
      },
      { id: "h2", field: "assignee_add", user: { id: by }, after: { id: 8 } },
    ],
  });
  expect(
    assignments("7", "abc", payload(9)).map((e) => [e.key, e.actor, e.ignored]),
  ).toEqual([
    ["assigned-h1", "Sarah", false],
    ["assigned", "Sarah", true],
  ]);
  expect(assignments("7", "abc", payload(7)).every((e) => e.ignored)).toBe(
    true,
  );
});
it("sends personal ClickUp tokens bare and OAuth tokens as Bearer", () => {
  expect(authorization("pk_1_AB")).toBe("pk_1_AB");
  expect(authorization("123_ab")).toBe("Bearer 123_ab");
});
it("shortens and cleans the context", () => {
  expect(excerpt("## Hi\n[doc](https://x) **now** <br>")).toBe("Hi doc now");
  expect(excerpt("a".repeat(500))).toHaveLength(240);
});
it("encrypts tokens and rejects tampering and wrong signatures", () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  const sealed = seal("secret-token");
  expect(sealed).not.toContain("secret");
  expect(unseal(sealed)).toBe("secret-token");
  const bytes = Buffer.from(sealed, "base64");
  bytes[bytes.length - 1] ^= 1;
  expect(() => unseal(bytes.toString("base64"))).toThrow();
  const mac = createHmac("sha256", "k").update("body").digest("hex");
  expect(signed("body", "k", mac)).toBe(true);
  expect(signed("body!", "k", mac)).toBe(false);
  expect(signed("body", "", mac)).toBe(false);
  expect(signed("body", "k", null)).toBe(false);
  vi.unstubAllEnvs();
});
