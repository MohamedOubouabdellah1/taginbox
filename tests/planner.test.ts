import { it, expect } from "vitest";
import {
  blank,
  locate,
  day,
  wakeAt,
  apply,
  type Settings,
  type Task,
} from "../lib/planner";
const p: Settings = { zone: "UTC", first: 1, theme: "system", lang: "en" };
const now = Date.parse("2026-03-07T23:00:00Z");
const t = { ...blank(p, 1), title: "Task", anchor: "2026-03-06" };
const check = (patch: Partial<Task>, prefs = p) =>
  locate({ ...t, ...patch }, prefs, now);
it("places overdue, today, urgent, undated, week and later", () => {
  expect(check({ due: "2026-03-01" })).toEqual({ view: "today", carry: true });
  expect(check({ due: "2026-03-07" })).toEqual({ view: "today", carry: false });
  expect(check({ priority: "urgent", due: "2027-01-01" }).view).toBe("today");
  expect(check({}).view).toBe("week");
  expect(check({ due: "2026-03-08" }).view).toBe("week");
  expect(check({ due: "2026-03-09" }).view).toBe("later");
  expect(check({ due: "2026-03-08" }, { ...p, first: 0 }).view).toBe("later");
});
it("respects overrides, completion, wake and carry-over across midnight", () => {
  expect(check({ placement: "later", priority: "urgent" }).view).toBe("later");
  expect(check({ placement: "today" }).carry).toBe(true);
  expect(
    check({ placement: "today", wake: "2026-03-07T22:00:00Z" }).carry,
  ).toBe(false);
  expect(check({ wake: "2026-03-08T00:00:00Z" }).view).toBe("snoozed");
  expect(check({ completed: "2026-03-06T00:00:00Z" }).view).toBe("done");
  expect(day("Europe/Paris", now)).toBe("2026-03-08");
  expect(day("America/Toronto", now)).toBe("2026-03-07");
  expect(() => wakeAt("2026-03-08T02:30", "America/New_York")).toThrow();
  expect(() => wakeAt("2026-11-01T01:30", "America/New_York")).toThrow();
});
it("updates the same task and advances version", () => {
  const saved = apply([], { op: "save", task: t });
  expect(apply(saved, { op: "save", task: { ...saved[0], rank: 2 } })).toEqual([
    { ...t, version: 2, rank: 2 },
  ]);
});
