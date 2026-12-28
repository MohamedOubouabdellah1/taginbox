import {
  GripVertical,
  Check,
  AlarmClock,
  Calendar,
  CornerUpRight,
  ExternalLink,
  Flag,
  Ellipsis,
} from "lucide-react";
import { plus, day, type Settings, type Task, type View } from "../lib/planner";
import { sourceNames } from "./connections";
import { reasons } from "./inbox";
type Props = {
  t: Task & { view: View; carry: boolean };
  p: Settings;
  today: string;
  canOrder: boolean;
  focus: string;
  drag: string;
  dragging: (id: string) => void;
  drop: () => void;
  names: Record<string, string>;
  action: string;
  tr: (a: string, b: string) => string;
  fmt: (date: string) => string;
  localTime: (n: number) => string;
  toggle: (t: Task) => void;
  open: (mode: "actions" | "edit", t: Task) => void;
};
export function PlannerRow({
  t,
  p,
  today,
  canOrder,
  focus,
  drag,
  dragging,
  drop,
  names,
  action,
  tr,
  fmt,
  localTime,
  toggle,
  open,
}: Props) {
  const isDone = !!t.completed;
  const due =
    t.due === today
      ? names.today
      : t.due === plus(today, -1)
        ? tr("Yesterday", "Hier")
        : t.due === plus(today, 1)
          ? tr("Tomorrow", "Demain")
          : t.due
            ? fmt(t.due)
            : "";
  const movable = canOrder && !isDone;
  return (
    <article
      id={t.id}
      className={
        "task " +
        (isDone ? "finished " : "") +
        (focus === t.id ? "focused " : "") +
        (drag === t.id ? "dragged" : "")
      }
      onDragOver={(e) => {
        if (movable) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (movable) drop();
        dragging("");
      }}
    >
      {movable && (
        <span
          className="grip"
          draggable
          onDragStart={(e) => {
            dragging(t.id);
            e.dataTransfer.setData("text/plain", t.id);
          }}
          onDragEnd={() => dragging("")}
        >
          <GripVertical size={16} />
        </span>
      )}
      <button
        className="check"
        aria-label={
          (isDone ? tr("Reopen", "Rouvrir") : tr("Complete", "Terminer")) +
          " " +
          t.title
        }
        onClick={() => toggle(t)}
      >
        {isDone && <Check size={14} strokeWidth={3} />}
      </button>
      <button className="content" onClick={() => open("edit", t)}>
        <strong>{t.title}</strong>
        {t.origin?.summary && (
          <span className="context">{t.origin.summary}</span>
        )}
        <span className="meta">
          {t.source && t.origin && (
            <>
              <span className="badge origin">
                {sourceNames[t.source]} · {t.origin.place}
              </span>
              <span title={new Date(t.origin.taggedAt).toLocaleString(p.lang)}>
                {reasons(tr)[t.origin.reason]}
                {t.origin.actor && " " + tr("by", "par") + " " + t.origin.actor}
              </span>
              <span>
                {t.origin.closed
                  ? tr("Closed at source", "Fermée à la source") +
                    " · " +
                    t.origin.status
                  : t.origin.status}
              </span>
            </>
          )}
          {t.tag && (
            <span className={"badge " + t.tag}>
              <i />
              {names[t.tag]}
            </span>
          )}
          {t.view === "snoozed" ? (
            <span>
              <AlarmClock />
              {fmt(day(p.zone, Date.parse(t.wake!)))} ·{" "}
              {localTime(Date.parse(t.wake!))}
            </span>
          ) : (
            t.due && (
              <span className={!isDone && t.due < today ? "overdue" : ""}>
                <Calendar />
                {due}
              </span>
            )
          )}
          {t.carry && (
            <span>
              <CornerUpRight />
              {tr("Carried over", "Reportée")}
            </span>
          )}
          {!t.tag && !t.due && t.view !== "snoozed" && !t.carry && (
            <span>{names[t.view]}</span>
          )}
        </span>
      </button>
      {t.source && t.origin && (
        <a
          className="icon"
          href={t.origin.url}
          target="_blank"
          rel="noreferrer"
          aria-label={
            tr("Open in", "Ouvrir dans") +
            " " +
            sourceNames[t.source] +
            " " +
            t.title
          }
        >
          <ExternalLink size={17} />
        </a>
      )}
      <button
        className={"icon flag " + t.priority}
        title={names[t.priority]}
        aria-label={names[t.priority]}
        onClick={() => open("edit", t)}
      >
        <Flag
          size={17}
          fill={t.priority === "normal" ? "none" : "currentColor"}
        />
      </button>
      <button
        className="icon"
        aria-label={action + " " + t.title}
        onClick={() => open("actions", t)}
      >
        <Ellipsis size={20} />
      </button>
    </article>
  );
}
