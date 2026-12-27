import { useState, useEffect, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Sun,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  Clock3,
  Search,
  PanelLeft,
  Plus,
  ChevronRight,
  ChevronDown,
  Settings2,
  Settings as Gear,
  Check,
  Ellipsis,
  GripVertical,
  Flag,
  Calendar,
  CornerUpRight,
  CloudCheck,
  X,
  Keyboard,
  ArrowUp,
  ArrowDown,
  Trash2,
  LogOut,
  Undo2,
  HardDrive,
  SlidersHorizontal,
  AlarmClock,
  RotateCcw,
  Plug,
  ExternalLink,
} from "lucide-react";
import {
  blank,
  day,
  locate,
  plus,
  views,
  lanes,
  tags,
  priorities,
  wakeAt,
  type Task,
  type View,
  type Command,
  type Settings,
} from "../lib/planner";
import Scenery from "./scenery";
import { Brand } from "./login";
import Connections, { sourceNames } from "./connections";
type Props = {
  tasks: Task[];
  prefs: Settings;
  user: { id: string; email: string };
  send: (c: Command) => Promise<boolean>;
  reload: () => Promise<void>;
  pending: boolean;
  error: boolean;
  demo: boolean;
  saved: number;
};
const icons = {
  today: Sun,
  week: CalendarDays,
  later: CalendarRange,
  done: CheckCheck,
  snoozed: Clock3,
};
type Screen = View | NonNullable<Task["tag"]> | "search";
type Popup =
  | "edit"
  | "settings"
  | "keys"
  | "move"
  | "snooze"
  | "delete"
  | "actions"
  | "filter"
  | "commands"
  | "connections"
  | "";
export default function Workspace({
  tasks,
  prefs: p,
  user,
  send,
  reload,
  pending,
  error,
  demo,
  saved,
}: Props) {
  const [view, select] = useState<Screen>("today");
  const [term, typeCommand] = useState("");
  const [query, search] = useState("");
  const [now, tick] = useState(() => Date.now());
  const [notice] = useState(
    () => new URLSearchParams(location.search).get("connections") || "",
  );
  const [modal, show] = useState<Popup>(notice && !demo ? "connections" : "");
  const [mobile, drawer] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [finished, expand] = useState(false);
  const [filter, limit] = useState("");
  const [sort, order] = useState("manual");
  const [draft, edit] = useState<Task>();
  const [focus, highlight] = useState("");
  const [temp, change] = useState(p);
  const [wake, snooze] = useState("");
  const [invalid, warn] = useState(false);
  const [undo, offer] = useState<Task>();
  const [drag, dragging] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const tr = (a: string, b: string) => (p.lang === "fr" ? b : a);
  const names = {
    today: tr("Today", "Aujourd’hui"),
    week: tr("This week", "Cette semaine"),
    later: tr("Later", "Plus tard"),
    snoozed: tr("Snoozed", "En pause"),
    done: tr("Done", "Terminées"),
    work: tr("Work", "Travail"),
    personal: tr("Personal", "Personnel"),
    design: "Design",
    learning: tr("Learning", "Formation"),
    normal: tr("Normal", "Normale"),
    low: tr("Low", "Basse"),
    high: tr("High", "Haute"),
    urgent: tr("Urgent", "Urgente"),
    search: tr("Search", "Recherche"),
  };
  const actions = {
    commands: tr("Commands", "Commandes"),
    edit: tr("Edit task", "Modifier la tâche"),
    move: tr("Move to", "Déplacer vers"),
    settings: tr("Settings", "Paramètres"),
    keys: tr("Keyboard shortcuts", "Raccourcis clavier"),
    delete: tr("Delete task", "Supprimer la tâche"),
    snooze: tr("Snooze", "Mettre en pause"),
    actions: tr("Task actions", "Actions"),
    filter: tr("Sort and filter", "Trier et filtrer"),
    connections: tr("Connections", "Connexions"),
  };
  const reasons = {
    mention: tr("Mentioned", "Mention"),
    assignment: tr("Assigned", "Assignation"),
    review: tr("Review requested", "Relecture demandée"),
  };
  const today = day(p.zone, now);
  const fmt = (
    date: string,
    options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
  ) =>
    new Date(date + "T12:00:00Z").toLocaleDateString(p.lang, {
      timeZone: "UTC",
      ...options,
    });
  const localTime = (n: number) =>
    new Date(n).toLocaleTimeString(p.lang, {
      timeZone: p.zone,
      hour: "2-digit",
      minute: "2-digit",
    });
  const where = (t: Task) => locate(t, p, now, today);
  const rows = tasks.map((t) => ({ ...t, ...where(t) }));
  const matches = (typeofView: Screen) =>
    rows.filter((t) =>
      typeofView === "search"
        ? [
            t.title,
            t.notes,
            t.origin?.place,
            t.origin?.actor,
            t.origin?.summary,
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase())
        : t.view === typeofView ||
          (t.tag === typeofView && !["done", "snoozed"].includes(t.view)),
    );
  const list = matches(view)
    .filter((t) => !filter || t.priority === filter)
    .sort((a, b) => {
      if (sort === "due")
        return (a.due || "z").localeCompare(b.due || "z") || a.rank - b.rank;
      if (sort === "priority")
        return (
          ["urgent", "high", "normal", "low"].indexOf(a.priority) -
            ["urgent", "high", "normal", "low"].indexOf(b.priority) ||
          a.rank - b.rank
        );
      if (view === "done")
        return Date.parse(b.completed!) - Date.parse(a.completed!);
      return a.rank - b.rank || a.id.localeCompare(b.id);
    });
  const completed = rows.filter(
    (t) => t.completed && day(p.zone, Date.parse(t.completed)) === today,
  );
  const add = tr("Add task", "Ajouter une tâche");
  const saveText = tr("Save", "Enregistrer");
  const canOrder = sort === "manual" && view !== "done";
  const current = list.find((t) => t.id === focus) || list[0];
  const isTag = tags.some((t) => t === view);
  function navigate(v: Screen) {
    select(v);
    search("");
    limit("");
    highlight("");
    drawer(false);
  }
  function open(mode: Popup, t?: Task) {
    offer(undefined);
    edit(t);
    warn(false);
    change(p);
    snooze(plus(today, 1) + "T09:00");
    show(mode);
  }
  function create() {
    const rank = tasks.reduce((n, t) => Math.max(n, t.rank), 0) + 1024;
    open("edit", {
      ...blank(p, rank),
      tag: isTag ? (view as Task["tag"]) : null,
    });
  }
  function patch(data: Partial<Task>) {
    if (draft) edit({ ...draft, ...data });
  }
  async function save(task: Task, close = true) {
    const ok = await send({ op: "save", task });
    if (ok && close) show("");
    return ok;
  }
  async function toggle(t: Task) {
    const ok = await save({
      ...t,
      completed: t.completed ? null : new Date().toISOString(),
      wake: null,
      anchor: t.completed ? today : t.anchor,
    });
    if (ok) offer({ ...t, version: t.version + 1 });
  }
  function move(t: Task, to: Task["placement"]) {
    return save({
      ...t,
      placement: to,
      anchor: today,
      wake: null,
      completed: null,
    });
  }
  function reorder(t: Task, i: number) {
    if (!canOrder || i < 0 || i >= list.length) return;
    const rest = tasks
      .filter((x) => x.id !== t.id)
      .sort((a, b) => a.rank - b.rank);
    const dest = rest.findIndex((x) => x.id === list[i].id);
    if (dest < 0) return;
    const j = dest + (t.rank < list[i].rank ? 1 : 0);
    const a = rest[j - 1]?.rank,
      b = rest[j]?.rank;
    const rank =
      a === undefined ? b - 1024 : b === undefined ? a + 1024 : (a + b) / 2;
    save({ ...t, rank });
  }
  useEffect(() => {
    if (notice) history.replaceState(null, "", "/");
  }, [notice]);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 15000);
    const resume = () => tick(Date.now());
    window.addEventListener("focus", resume);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", resume);
    };
  }, []);
  useEffect(() => {
    if (undo) {
      const timeout = setTimeout(() => offer(undefined), 5000);
      return () => clearTimeout(timeout);
    }
  }, [undo]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (modal || e.isComposing) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        drawer(false);
        if (view === "search") navigate("today");
        highlight("");
        searchRef.current?.blur();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === "k") {
        e.preventDefault();
        typeCommand("");
        open("commands");
        return;
      }
      if (k === "/" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        collapse(false);
        if (innerWidth < 801) drawer(true);
        setTimeout(() => searchRef.current?.focus(), 40);
        return;
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (k === "n") create();
      if (k === "?") open("keys");
      if (!current) return;
      if (k === "j" || k === "k") {
        e.preventDefault();
        const i = list.findIndex((t) => t.id === focus);
        const row =
          list[
            Math.min(list.length - 1, Math.max(0, i + (k === "j" ? 1 : -1)))
          ];
        highlight(row.id);
        document.getElementById(row.id)?.scrollIntoView({ block: "nearest" });
      }
      if (k === "m") open("move", current);
      if (k === "s" && !current.completed) open("snooze", current);
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("button, a") &&
        !focus
      )
        return;
      if (k === " ") {
        e.preventDefault();
        toggle(current);
      }
      if (k === "enter") {
        e.preventDefault();
        open("edit", current);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  function row(t: (typeof rows)[number], i: number) {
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
        key={t.id}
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
          const source = list.find((x) => x.id === drag);
          if (source && movable) reorder(source, i);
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
                <span
                  title={new Date(t.origin.taggedAt).toLocaleString(p.lang)}
                >
                  {reasons[t.origin.reason]}
                  {t.origin.actor &&
                    " " + tr("by", "par") + " " + t.origin.actor}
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
          aria-label={actions.actions + " " + t.title}
          onClick={() => open("actions", t)}
        >
          <Ellipsis size={20} />
        </button>
      </article>
    );
  }
  const position = list.findIndex((t) => t.id === draft?.id);
  const commands = [
    { label: add, run: create },
    ...views.map((v) => ({
      label: names[v],
      run: () => {
        navigate(v);
        show("");
      },
    })),
    ...(demo
      ? []
      : [{ label: actions.connections, run: () => open("connections") }]),
    { label: actions.settings, run: () => open("settings") },
    { label: actions.keys, run: () => open("keys") },
    ...tasks.map((t) => ({ label: t.title, run: () => open("edit", t) })),
  ]
    .filter((c) => c.label.toLowerCase().includes(term.trim().toLowerCase()))
    .slice(0, 12);
  const placementOptions = (
    <>
      <option value="">{tr("Automatic", "Automatique")}</option>
      {lanes.map((l) => (
        <option value={l} key={l}>
          {names[l]}
        </option>
      ))}
    </>
  );
  return (
    <div
      className={
        "shell " + (collapsed ? "collapsed " : "") + (mobile ? "mobile" : "")
      }
      onPointerDown={() => highlight("")}
      onKeyDown={(e) => {
        if (e.key === "Tab") highlight("");
      }}
    >
      {mobile && (
        <button
          className="scrim"
          aria-label={tr("Close", "Fermer")}
          onClick={() => drawer(false)}
        />
      )}
      <aside>
        <Brand />
        <label className="search">
          <Search size={17} />
          <input
            aria-label={names.search}
            ref={searchRef}
            value={query}
            placeholder={names.search}
            onChange={(e) => {
              search(e.target.value);
              select(e.target.value ? "search" : "today");
              limit("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                drawer(false);
                e.currentTarget.blur();
              }
            }}
          />
          <button
            title={actions.commands}
            onClick={(e) => {
              e.preventDefault();
              typeCommand("");
              open("commands");
            }}
          >
            <kbd>⌘ K</kbd>
          </button>
        </label>
        <nav>
          {views.map((v) => {
            const Icon = icons[v];
            return (
              <button
                key={v}
                className={view === v ? "active" : ""}
                onClick={() => navigate(v)}
              >
                <Icon />
                {names[v]}
                <small>{matches(v).length}</small>
              </button>
            );
          })}
        </nav>
        <div className="rule" />
        <h3>{tr("Labels", "Étiquettes")}</h3>
        <nav>
          {tags.map((tag) => (
            <button
              key={tag}
              onClick={() => navigate(tag)}
              className={view === tag ? "active" : ""}
            >
              <i className={tag} />
              {names[tag]}
              <small>{matches(tag).length}</small>
            </button>
          ))}
        </nav>
        <div className="grow" />
        <nav>
          {!demo && (
            <button onClick={() => open("connections")}>
              <Plug />
              {actions.connections}
            </button>
          )}
          <button onClick={() => open("settings")}>
            <Gear />
            {actions.settings}
          </button>
        </nav>
        <button className="profile" onClick={() => open("settings")}>
          <b>{demo ? "AM" : user.email.slice(0, 2).toUpperCase()}</b>
          <span>
            {user.email}
            <small>
              {demo
                ? tr("Local preview", "Aperçu local")
                : tr("My account", "Mon compte")}
            </small>
          </span>
          <ChevronDown size={16} />
        </button>
      </aside>
      <div className="page">
        <header>
          <button
            className="icon"
            aria-label={tr("Toggle sidebar", "Afficher le menu")}
            onClick={() =>
              innerWidth < 801 ? drawer(!mobile) : collapse(!collapsed)
            }
          >
            <PanelLeft size={19} />
          </button>
          <em />
          <span className="crumb">
            {tr("My workspace", "Mon espace")}
            <ChevronRight size={14} />
          </span>
          <strong>{names[view]}</strong>
          <div className="grow" />
          <span className="sync" title={localTime(saved)}>
            {demo ? <HardDrive size={16} /> : <CloudCheck size={17} />}{" "}
            {pending
              ? "…"
              : demo
                ? tr("Saved locally", "Sauvegarde locale")
                : tr("Saved", "Enregistré") + " " + localTime(saved)}
          </span>
          <button
            className="icon"
            aria-label={actions.keys}
            title={actions.keys}
            onClick={() => open("keys")}
          >
            <Keyboard size={19} />
          </button>
        </header>
        <main className="board">
          <section className="banner">
            <Scenery />
            <div>
              <h1>{names[view]}</h1>
              <p>
                {fmt(today, { weekday: "long", month: "long", day: "numeric" })}
              </p>
            </div>
          </section>
          <div className="bar">
            <h2>{tr("Tasks", "Tâches")}</h2>
            <span className="count">{list.length}</span>
            <div className="grow" />
            <button
              className={
                "soft " + (filter || sort !== "manual" ? "marked" : "")
              }
              onClick={() => open("filter")}
              aria-label={actions.filter}
            >
              <SlidersHorizontal size={16} />
              <span>{tr("View", "Affichage")}</span>
              <ChevronDown size={14} />
            </button>
            <button className="primary" onClick={create}>
              <Plus size={18} />
              {add}
            </button>
          </div>
          <div className="stack">{list.map(row)}</div>
          {!list.length && (
            <div className="empty">
              <CheckCheck size={34} />
              <h2>
                {view === "search" || filter
                  ? tr("No matching tasks", "Aucun résultat")
                  : tr("No tasks here", "Aucune tâche ici")}
              </h2>
              {filter ? (
                <button className="soft" onClick={() => limit("")}>
                  {tr("Clear filter", "Effacer le filtre")}
                </button>
              ) : (
                <button className="soft" onClick={create}>
                  {add}
                </button>
              )}
            </div>
          )}
          {view === "today" && completed.length > 0 && (
            <>
              <button
                className="disclose"
                aria-expanded={finished}
                onClick={() => expand(!finished)}
              >
                {finished ? <ChevronDown /> : <ChevronRight />}
                {tr("Completed today", "Terminées aujourd’hui")}{" "}
                <span className="count">{completed.length}</span>
              </button>
              {finished && <div className="stack">{completed.map(row)}</div>}
            </>
          )}
        </main>
      </div>
      {error && !modal && (
        <div className="toast" role="alert">
          {tr(
            "Could not save. Reload to check for changes.",
            "Échec de sauvegarde. Rechargez la page.",
          )}{" "}
          <button onClick={() => location.reload()}>
            {tr("Reload", "Recharger")}
          </button>
        </div>
      )}
      {undo && !error && !modal && (
        <div className="toast" role="status">
          {undo.completed
            ? tr("Task reopened", "Tâche rouverte")
            : tr("Task completed", "Tâche terminée")}
          <button
            onClick={() => {
              save(undo);
              offer(undefined);
            }}
          >
            <Undo2 size={16} />
            {tr("Undo", "Annuler")}
          </button>
        </div>
      )}
      <Dialog.Root
        open={!!modal}
        onOpenChange={(v) => {
          if (!v) show("");
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content className="dialog" aria-describedby={undefined}>
            <div className="flex items-center justify-between">
              <Dialog.Title>
                {modal === "edit" && !draft?.version
                  ? add
                  : modal
                    ? actions[modal]
                    : ""}
              </Dialog.Title>
              <Dialog.Close className="icon" aria-label={tr("Close", "Fermer")}>
                <X size={18} />
              </Dialog.Close>
            </div>
            {modal === "edit" && draft && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!draft.title.trim()) {
                    warn(true);
                    return;
                  }
                  const original = tasks.find((t) => t.id === draft.id);
                  const target = where(draft).view;
                  const changed =
                    original &&
                    (original.placement !== draft.placement ||
                      where(original).view !== target);
                  const task = {
                    ...draft,
                    title: draft.title.trim(),
                    anchor: changed ? today : draft.anchor,
                  };
                  if ((await save(task)) && (!original || changed))
                    navigate(target);
                }}
              >
                <label>
                  {tr("Title", "Titre")}
                  <input
                    autoFocus
                    required
                    maxLength={180}
                    value={draft.title}
                    onChange={(e) => patch({ title: e.target.value })}
                    placeholder={tr("What needs doing?", "Que faut-il faire ?")}
                  />
                </label>
                <label>
                  Notes
                  <textarea
                    maxLength={4000}
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => patch({ notes: e.target.value })}
                  />
                </label>
                <div className="pair">
                  <label>
                    {tr("Due date", "Échéance")}
                    <input
                      type="date"
                      value={draft.due || ""}
                      min="0001-01-01"
                      max="9999-12-31"
                      onChange={(e) => patch({ due: e.target.value || null })}
                    />
                  </label>
                  <label>
                    {tr("Priority", "Priorité")}
                    <select
                      value={draft.priority}
                      onChange={(e) =>
                        patch({ priority: e.target.value as Task["priority"] })
                      }
                    >
                      {priorities.map((v) => (
                        <option key={v} value={v}>
                          {names[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr("Label", "Étiquette")}
                    <select
                      value={draft.tag || ""}
                      onChange={(e) =>
                        patch({ tag: (e.target.value as Task["tag"]) || null })
                      }
                    >
                      <option value="">{tr("None", "Aucune")}</option>
                      {tags.map((v) => (
                        <option key={v} value={v}>
                          {names[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr("Plan", "Planifier")}
                    <select
                      value={draft.placement || ""}
                      onChange={(e) =>
                        patch({
                          placement:
                            (e.target.value as Task["placement"]) || null,
                        })
                      }
                    >
                      {placementOptions}
                    </select>
                  </label>
                </div>
                <div className="foot">
                  <span>
                    {tr("List", "Liste")} · {names[where(draft).view]}
                  </span>
                  <button className="primary" disabled={pending}>
                    {draft.version ? saveText : add}
                  </button>
                </div>
              </form>
            )}
            {modal === "actions" && draft && (
              <div className="options">
                <button onClick={() => show("edit")}>
                  <Settings2 />
                  {actions.edit}
                </button>
                <button onClick={() => show("move")}>
                  <CornerUpRight />
                  {actions.move}
                </button>
                {draft.wake && Date.parse(draft.wake) > now ? (
                  <button
                    onClick={() =>
                      save({ ...draft, wake: null, anchor: today })
                    }
                  >
                    <RotateCcw />
                    {tr("Wake now", "Réactiver")}
                  </button>
                ) : (
                  !draft.completed && (
                    <button onClick={() => show("snooze")}>
                      <AlarmClock />
                      {actions.snooze}
                    </button>
                  )
                )}
                {canOrder && position >= 0 && (
                  <>
                    <button
                      disabled={position === 0}
                      onClick={() => reorder(draft, position - 1)}
                    >
                      <ArrowUp />
                      {tr("Move up", "Monter")}
                    </button>
                    <button
                      disabled={position === list.length - 1}
                      onClick={() => reorder(draft, position + 1)}
                    >
                      <ArrowDown />
                      {tr("Move down", "Descendre")}
                    </button>
                  </>
                )}
                <button className="danger" onClick={() => show("delete")}>
                  <Trash2 />
                  {actions.delete}
                </button>
              </div>
            )}
            {modal === "move" && draft && (
              <div className="options">
                {lanes.map((l) => {
                  const Icon = icons[l];
                  return (
                    <button key={l} onClick={() => move(draft, l)}>
                      <Icon />
                      {names[l]}
                      {draft.placement === l && <Check />}
                    </button>
                  );
                })}
                <button onClick={() => move(draft, null)}>
                  <RotateCcw />
                  {tr("Automatic", "Automatique")}
                </button>
              </div>
            )}
            {modal === "delete" && draft && (
              <>
                <p>{draft.title}</p>
                <div className="foot">
                  <Dialog.Close>{tr("Cancel", "Annuler")}</Dialog.Close>
                  <button
                    className="primary red"
                    onClick={async () => {
                      if (
                        await send({
                          op: "delete",
                          id: draft.id,
                          version: draft.version,
                        })
                      )
                        show("");
                    }}
                  >
                    {actions.delete}
                  </button>
                </div>
              </>
            )}
            {modal === "snooze" && draft && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    const instant = wakeAt(wake, p.zone);
                    if (Date.parse(instant) <= Date.now()) throw Error();
                    save({ ...draft, wake: instant, completed: null });
                  } catch {
                    warn(true);
                  }
                }}
              >
                <label>
                  {p.zone}
                  <input
                    required
                    type="datetime-local"
                    value={wake}
                    onChange={(e) => snooze(e.target.value)}
                  />
                </label>
                <button className="primary">{actions.snooze}</button>
              </form>
            )}
            {modal === "filter" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  show("");
                }}
              >
                <label>
                  {tr("Sort by", "Trier par")}
                  <select value={sort} onChange={(e) => order(e.target.value)}>
                    <option value="manual">
                      {view === "done"
                        ? tr("Recently completed", "Dernières tâches terminées")
                        : tr("Manual order", "Ordre manuel")}
                    </option>
                    <option value="due">{tr("Due date", "Échéance")}</option>
                    <option value="priority">
                      {tr("Priority", "Priorité")}
                    </option>
                  </select>
                </label>
                <label>
                  {tr("Priority", "Priorité")}
                  <select
                    value={filter}
                    onChange={(e) => limit(e.target.value)}
                  >
                    <option value="">{tr("All", "Toutes")}</option>
                    {priorities.map((v) => (
                      <option value={v} key={v}>
                        {names[v]}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="primary">OK</button>
              </form>
            )}
            {modal === "settings" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await send({ op: "settings", prefs: temp })) {
                    show("");
                    drawer(false);
                  }
                }}
              >
                <label>
                  {tr("Language", "Langue")}
                  <select
                    value={temp.lang}
                    onChange={(e) =>
                      change({
                        ...temp,
                        lang: e.target.value as Settings["lang"],
                      })
                    }
                  >
                    <option value="en">English</option>
                    <option value="fr">Français</option>
                  </select>
                </label>
                <label>
                  {tr("Appearance", "Apparence")}
                  <select
                    value={temp.theme}
                    onChange={(e) =>
                      change({
                        ...temp,
                        theme: e.target.value as Settings["theme"],
                      })
                    }
                  >
                    <option value="system">{tr("System", "Système")}</option>
                    <option value="light">{tr("Light", "Clair")}</option>
                    <option value="dark">{tr("Dark", "Sombre")}</option>
                  </select>
                </label>
                <label>
                  {tr("Time zone", "Fuseau horaire")}
                  <select
                    value={temp.zone}
                    onChange={(e) => change({ ...temp, zone: e.target.value })}
                  >
                    {Array.from(
                      new Set([
                        p.zone,
                        "UTC",
                        ...Intl.supportedValuesOf("timeZone"),
                      ]),
                    ).map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr("Start of week", "Début de semaine")}
                  <select
                    value={temp.first}
                    onChange={(e) =>
                      change({
                        ...temp,
                        first: Number(e.target.value) as Settings["first"],
                      })
                    }
                  >
                    {[1, 2, 3, 4, 5, 6, 0].map((n) => (
                      <option value={n} key={n}>
                        {fmt(plus("2026-01-04", n), { weekday: "long" })}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="foot">
                  {demo ? (
                    <span>{tr("Local preview", "Aperçu local")}</span>
                  ) : (
                    <button
                      type="button"
                      className="soft"
                      onClick={() => send({ op: "logout" })}
                    >
                      <LogOut size={15} />
                      {tr("Sign out", "Déconnexion")}
                    </button>
                  )}
                  <button className="primary">{saveText}</button>
                </div>
              </form>
            )}
            {modal === "connections" && (
              <Connections
                owner={user.id}
                notice={notice}
                tr={tr}
                time={localTime}
                onSynced={reload}
              />
            )}
            {modal === "commands" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commands[0]?.run();
                }}
              >
                <label>
                  {names.search}
                  <input
                    autoFocus
                    value={term}
                    onChange={(e) => typeCommand(e.target.value)}
                  />
                </label>
                <div className="options">
                  {commands.map((c, i) => (
                    <button type="button" key={i} onClick={c.run}>
                      <ChevronRight />
                      <span className="truncate">{c.label}</span>
                    </button>
                  ))}
                  {!commands.length && (
                    <p>{tr("No matches", "Aucun résultat")}</p>
                  )}
                </div>
              </form>
            )}
            {modal === "keys" && (
              <div className="keys">
                {[
                  ["Ctrl / ⌘ K", actions.commands],
                  ["N", add],
                  ["/", names.search],
                  ["J / K", tr("Next / previous", "Suivante / précédente")],
                  ["Enter", actions.edit],
                  ["Space", tr("Complete or reopen", "Terminer ou rouvrir")],
                  ["M", actions.move],
                  ["S", actions.snooze],
                  ["?", actions.keys],
                ].map(([key, title]) => (
                  <div key={key}>
                    {title}
                    <kbd>{key}</kbd>
                  </div>
                ))}
              </div>
            )}
            {invalid && (
              <p className="danger" role="alert">
                {modal === "edit"
                  ? tr("Enter a title.", "Saisissez un titre.")
                  : tr(
                      "Choose an unambiguous future time.",
                      "Choisissez une heure future non ambiguë.",
                    )}
              </p>
            )}
            {error && (
              <p className="danger" role="alert">
                {tr(
                  "Save failed. Reload to check for conflicts.",
                  "Échec de sauvegarde. Rechargez la page.",
                )}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
