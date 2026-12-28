import { get } from "./clickup";
import type { Context } from "./types";
import { day, type Selection } from "../planner";
import {
  newest,
  normalize,
  selected,
  sprintName,
  matches,
  type Sprint,
  type Ticket,
} from "../inbox";

type List = {
  id: string;
  name: string;
  start_date?: string;
  due_date?: string;
  statuses?: { status: string }[];
};
type Raw = {
  id: string;
  name: string;
  url: string;
  status: { status: string; color: string; type: string };
  priority?: { priority: string };
  assignees: { id: number; username: string }[];
  due_date?: string;
  tags: { name: string }[];
  points?: number;
  time_estimate?: number;
  date_updated: string;
  parent?: string;
};
export function ticket(t: Raw, sprint: string, ctx: Context): Ticket {
  return {
    id: t.id,
    title: t.name,
    url: "https://app.clickup.com/t/" + encodeURIComponent(t.id),
    sprint,
    status: t.status.status,
    color: t.status.color,
    priority: t.priority?.priority || "",
    people: t.assignees.map((a) => a.username || "—"),
    mine: t.assignees.some((a) => String(a.id) === ctx.me.id),
    due: t.due_date ? day(ctx.zone, +t.due_date) : null,
    closed: ["done", "closed"].includes(t.status.type),
    tags: t.tags.map((a) => a.name),
    estimate: [
      t.points != null ? t.points + " pts" : "",
      t.time_estimate ? t.time_estimate / 60000 + " min" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    updated: +t.date_updated,
    parent: t.parent,
  };
}
export async function sprints(ctx: Context, p: Selection) {
  const read = (path: string) => get(ctx.access, path);
  const lists: Sprint[] = [];
  function include(rows: List[], space: string, folder = "") {
    for (const l of rows)
      if (sprintName(l.name, folder))
        lists.push({
          id: String(l.id),
          name: l.name,
          group: [space, folder].filter(Boolean).join(" / "),
          date: Number(l.start_date || l.due_date || 0),
          statuses: [],
        });
  }
  for (const team of (await read("/team")).teams) {
    for (const space of (await read("/team/" + team.id + "/space")).spaces) {
      const path = "/space/" + space.id;
      include((await read(path + "/list")).lists, space.name);
      for (const f of (await read(path + "/folder")).folders)
        include(
          f.lists ?? (await read("/folder/" + f.id + "/list")).lists,
          space.name,
          f.name,
        );
    }
  }
  lists.sort(newest);
  const tasks = new Map<string, Ticket>();
  for (const list of selected(lists, p)) {
    const path = "/list/" + list.id;
    const detail: List = await read(path);
    list.statuses = [
      ...new Set((detail.statuses || []).map((s) => normalize(s.status))),
    ];
    for (let page = 0; ; page++) {
      const data: { tasks: Raw[]; last_page?: boolean } = await read(
        path +
          "/task?include_closed=true&subtasks=true&include_timl=true&page=" +
          page,
      );
      for (const raw of data.tasks) {
        const t = ticket(raw, list.name, ctx);
        if (!list.statuses.includes(normalize(t.status)))
          list.statuses.push(normalize(t.status));
        if (matches(t, p)) tasks.set(t.id, t);
      }
      if (
        data.last_page ||
        !data.tasks.length ||
        (data.last_page == null && data.tasks.length < 100)
      )
        break;
    }
  }
  return { lists, tasks: [...tasks.values()] };
}
