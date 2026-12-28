import { day, type Task, type Selection } from "./planner";
import { Temporal } from "@js-temporal/polyfill";
export type Sprint = {
  id: string;
  name: string;
  group: string;
  date: number;
  statuses: string[];
};
export type Ticket = {
  id: string;
  title: string;
  url: string;
  sprint: string;
  status: string;
  color: string;
  priority: string;
  people: string[];
  mine: boolean;
  due: string | null;
  closed: boolean;
  tags: string[];
  estimate: string;
  updated: number;
  parent?: string;
};
export type Board = { lists: Sprint[]; tasks: Ticket[] };
export const sprintName = (name: string, folder = "") =>
  /sprint/i.test(name) || /sprint/i.test(folder);
export function newest(a: Sprint, b: Sprint) {
  const numbers = (s: string) => s.match(/\d+/g)?.map(Number) || [];
  const x = numbers(a.name),
    y = numbers(b.name);
  return (
    b.date - a.date ||
    (y.at(-2) ?? 0) - (x.at(-2) ?? 0) ||
    (y.at(-1) ?? 0) - (x.at(-1) ?? 0) ||
    b.name.localeCompare(a.name)
  );
}
export const normalize = (s: string) => s.trim().toLowerCase();
export const selected = (lists: Sprint[], p: Selection) =>
  p.lists ? lists.filter((l) => p.lists!.includes(l.id)) : lists.slice(0, 1);
export function matches(t: Ticket, p: Selection) {
  return (
    p.statuses.some((s) => normalize(s) === normalize(t.status)) &&
    (p.who === "all" || (p.who === "mine" ? t.mine : !t.people.length))
  );
}
export function active(t: Task, now: number) {
  const o = t.origin;
  return (
    !!o &&
    !t.completed &&
    !(t.wake && Date.parse(t.wake) > now) &&
    !o.closed &&
    o.reason !== "sprint" &&
    !(o.reason === "review" && o.pending === false)
  );
}
export function dates(zone: string, now: number, item: Task | Ticket) {
  const today = day(zone, now);
  const task = "origin" in item ? item : null;
  const o = task?.origin;
  const github = task?.source === "github";
  const tag =
    o && o.reason !== "sprint" ? day(zone, Date.parse(o.taggedAt)) : null;
  const due = github ? null : o ? o.due : item.due;
  const inactive = task
    ? (!active(task, now) && o?.reason !== "sprint") ||
      !!task.completed ||
      !!(task.wake && Date.parse(task.wake) > now) ||
      o?.closed
    : "closed" in item && item.closed;
  const oldest = [tag, due]
    .filter((x): x is string => !!x && x < today)
    .sort()[0];
  const late =
    !inactive && oldest && !(github && o?.reason === "approved")
      ? Temporal.PlainDate.from(oldest).until(today).days
      : 0;
  return { today: tag === today || due === today, late };
}
