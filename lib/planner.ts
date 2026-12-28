import { z } from "zod";
import { Temporal } from "@js-temporal/polyfill";
export const lanes = ["today", "week", "later"] as const;
export const views = [...lanes, "done", "snoozed"] as const;
export type View = (typeof views)[number];
export const priorities = ["normal", "low", "high", "urgent"] as const;
export const tags = ["work", "personal", "design", "learning"] as const;
export const selection = z.object({
  lists: z.array(z.string().regex(/^[\w-]+$/)).optional(),
  statuses: z.array(z.string()).default(["ready for dev"]),
  who: z.enum(["mine", "free", "all"]).default("mine"),
  cards: z.boolean().default(false),
});
export type Selection = z.infer<typeof selection>;
export const settings = z.object({
  inbox: selection.nullish().catch(null),
  lang: z.enum(["en", "fr"]),
  theme: z.enum(["light", "dark", "system"]),
  zone: z
    .string()
    .max(80)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
  first: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
});
export type Settings = z.infer<typeof settings>;
export const item = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(180),
  notes: z.string().max(4000),
  priority: z.enum(priorities),
  tag: z.enum(tags).nullable(),
  due: z.iso.date().nullable(),
  placement: z.enum(lanes).nullable(),
  anchor: z.iso.date(),
  rank: z.number().finite(),
  wake: z.iso.datetime({ offset: true }).nullable(),
  completed: z.iso.datetime({ offset: true }).nullable(),
  version: z.int().nonnegative(),
});
/** What the source last said, and the latest tag. Written only by the sync. */
export const provenance = z.object({
  title: z.string(),
  priority: z.enum(priorities),
  due: z.iso.date().nullable(),
  place: z.string(),
  status: z.string(),
  closed: z.boolean(),
  pr: z.boolean().optional(),
  pending: z.boolean().optional(),
  diff: z.string().optional(),
  reason: z.enum([
    "mention",
    "assignment",
    "review",
    "approved",
    "changes",
    "feedback",
    "sprint",
  ]),
  actor: z.string().nullable(),
  url: z.string().startsWith("https://"),
  summary: z.string(),
  taggedAt: z.iso.datetime({ offset: true }),
});
export const stored = item.extend({
  external_id: z.string().nullable().optional(),
  source: z.enum(["github", "clickup"]).nullable().default(null),
  origin: provenance.nullable().default(null).catch(null),
});
export type Task = z.infer<typeof stored>;
export const snapshot = z.object({
  tasks: z.array(stored),
  prefs: settings.nullable(),
});
export const command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), task: item }),
  z.object({
    op: z.literal("delete"),
    id: z.uuid(),
    version: z.int().positive(),
  }),
  z.object({ op: z.literal("settings"), prefs: settings }),
  z.object({ op: z.literal("logout") }),
]);
export type Command = z.infer<typeof command>;
export function day(zone: string, now = Date.now()) {
  return Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(zone)
    .toPlainDate()
    .toString();
}
export function plus(date: string, n: number) {
  return Temporal.PlainDate.from(date).add({ days: n }).toString();
}
export function wakeAt(local: string, zone: string) {
  return Temporal.PlainDateTime.from(local)
    .toZonedDateTime(zone, { disambiguation: "reject" })
    .toInstant()
    .toString();
}
export function locate(
  t: Task,
  p: Settings,
  now = Date.now(),
  today = day(p.zone, now),
) {
  if (t.completed) return { view: "done", carry: false } as const;
  if (t.wake && Date.parse(t.wake) > now)
    return { view: "snoozed", carry: false } as const;
  const weekday = Temporal.PlainDate.from(today).dayOfWeek;
  const end = plus(today, 6 - ((weekday - p.first + 7) % 7));
  const urgent = t.priority === "urgent";
  const view =
    t.placement ??
    (urgent || (t.due && t.due <= today)
      ? "today"
      : !t.due || t.due <= end
        ? "week"
        : "later");
  const since = t.wake
    ? [day(p.zone, Date.parse(t.wake)), t.anchor].sort()[1]
    : t.anchor;
  const carry =
    view === "today" &&
    since < today &&
    (!!t.placement || urgent || !!(t.due && t.due < today));
  return { view, carry };
}
export function blank(p: Settings, rank: number): Task {
  return {
    id: crypto.randomUUID(),
    title: "",
    notes: "",
    priority: "normal",
    tag: null,
    due: null,
    placement: null,
    anchor: day(p.zone),
    rank,
    wake: null,
    completed: null,
    version: 0,
    source: null,
    origin: null,
  };
}
export function apply(tasks: Task[], c: Command) {
  if (c.op === "delete") return tasks.filter((t) => t.id !== c.id);
  if (c.op === "save") {
    const known = tasks.find((t) => t.id === c.task.id);
    return [
      ...tasks.filter((t) => t.id !== c.task.id),
      {
        external_id: known?.external_id,
        source: known?.source ?? null,
        origin: known?.origin ?? null,
        ...c.task,
        version: c.task.version + 1,
      },
    ];
  }
  return tasks;
}
