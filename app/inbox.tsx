import { useState, useEffect } from "react";
import {
  ArrowDownUp,
  ArrowUpRight,
  Check,
  GitPullRequest,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Search,
} from "lucide-react";
import type { Selection, Settings, Task } from "../lib/planner";
import { active, dates, selected, type Ticket } from "../lib/inbox";
import type { InboxState } from "./use-inbox";
import { sourceNames } from "./connections";
type Tr = (a: string, b: string) => string;
export type Page = "home" | "github" | "clickup";
export function reasons(tr: Tr) {
  return {
    review: tr("Review PR", "Relire la PR"),
    changes: tr("Make changes", "Corriger"),
    feedback: tr("Review feedback", "Lire les retours"),
    approved: tr("Approved", "Approuvée"),
    mention: tr("Reply", "Répondre"),
    assignment: tr("Assigned to you", "À traiter"),
    sprint: tr("Pick up", "À prendre"),
  };
}
type Entry = {
  id: string;
  title: string;
  source: "github" | "clickup";
  at: number;
  task?: Task;
  ticket?: Ticket;
  hidden?: boolean;
  group: number;
  late: number;
  today: boolean;
};
export function entries(
  tasks: Task[],
  tickets: Ticket[],
  p: Settings,
  now: number,
) {
  const rows: Entry[] = [];
  const linked = new Map(
    tasks.filter((x) => x.source === "clickup").map((x) => [x.external_id, x]),
  );
  for (const t of tasks) {
    if (!active(t, now) || !t.source || !t.origin) continue;
    const o = t.origin;
    rows.push({
      id: t.id,
      source: t.source,
      title: t.title,
      at: Date.parse(o.taggedAt),
      task: t,
      group:
        o.pending || o.reason === "review"
          ? 0
          : ["approved", "changes", "feedback"].includes(o.reason)
            ? 1
            : o.pr
              ? 3
              : 2,
      ...dates(p.zone, now, t),
    });
  }
  for (const t of tickets) {
    const known = linked.get(t.id);
    rows.push({
      id: t.id,
      source: "clickup",
      title: t.title,
      at: t.updated,
      ticket: t,
      group: 4,
      hidden:
        !!known?.completed || !!(known?.wake && Date.parse(known.wake) > now),
      ...dates(
        p.zone,
        now,
        known?.completed || (known?.wake && Date.parse(known.wake) > now)
          ? known
          : t,
      ),
    });
  }
  return rows;
}
export function homeRows(rows: Entry[]) {
  const tags = new Set(rows.map((r) => r.task?.external_id));
  return rows.filter((r) => !r.hidden && (!r.ticket || !tags.has(r.id)));
}
function Filters({
  state,
  save,
  tr,
}: {
  state: InboxState;
  save: (p: Selection) => void;
  tr: Tr;
}) {
  const { board, prefs: p } = state;
  useEffect(() => {
    function close(e: Event) {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      document
        .querySelectorAll<HTMLDetailsElement>(".tools details[open]")
        .forEach((menu) => {
          if (e instanceof KeyboardEvent || !menu.contains(e.target as Node))
            menu.open = false;
        });
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const chosen = selected(board.lists, p);
  const ids = chosen.map((l) => l.id);
  const statuses = [...new Set(chosen.flatMap((l) => l.statuses))];
  const toggle = (values: string[], key: string) =>
    values.includes(key) ? values.filter((s) => s !== key) : [...values, key];
  const groups = [...new Set(board.lists.map((l) => l.group))];
  const missing = chosen.filter((l) => !l.statuses.includes("ready for dev"));
  return (
    <>
      <div className="tools">
        <details name="sprint-filters">
          <summary>Sprints · {ids.length}</summary>
          <div>
            {groups.map((g) => (
              <fieldset key={g}>
                <legend>{g}</legend>
                {board.lists
                  .filter((l) => l.group === g)
                  .map((l) => (
                    <label key={l.id}>
                      <input
                        type="checkbox"
                        checked={ids.includes(l.id)}
                        onChange={() =>
                          save({ ...p, lists: toggle(ids, l.id) })
                        }
                      />
                      {l.name}
                    </label>
                  ))}
              </fieldset>
            ))}
          </div>
        </details>
        <details name="sprint-filters">
          <summary>
            {tr("Status", "Statut")} · {p.statuses.length}
          </summary>
          <div>
            {[...new Set([...statuses, ...p.statuses])].map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={p.statuses.includes(s)}
                  onChange={() =>
                    save({ ...p, statuses: toggle(p.statuses, s) })
                  }
                />
                {s}
              </label>
            ))}
          </div>
        </details>
        <select
          aria-label={tr("Assignee", "Attribution")}
          value={p.who}
          onChange={(e) =>
            save({ ...p, who: e.target.value as Selection["who"] })
          }
        >
          <option value="mine">
            {tr("Assigned to me", "Mes tâches assignées")}
          </option>
          <option value="free">{tr("Unassigned", "Non attribuées")}</option>
          <option value="all">{tr("Everyone", "Tout le monde")}</option>
        </select>
      </div>
      <p>
        {chosen.map((l) => l.name).join(", ")} · {p.statuses.join(", ")}
      </p>
      {!state.loading &&
        (!board.lists.length ? (
          <p>{tr("No sprint lists found", "Aucun sprint trouvé")}</p>
        ) : !chosen.length ? (
          <p>{tr("Select a sprint", "Sélectionnez un sprint")}</p>
        ) : (
          missing.length > 0 && (
            <p>
              {tr(
                "No “ready for dev” status in ",
                "Statut « ready for dev » absent de ",
              )}
              {missing.map((l) => l.name).join(", ")}
            </p>
          )
        ))}
    </>
  );
}
export default function Inbox({
  page,
  state,
  rows,
  p,
  save,
  tr,
  connect,
  tasks,
  complete,
  edit,
}: {
  page: Page;
  state: InboxState;
  rows: Entry[];
  p: Settings;
  save: (p: Selection) => void;
  tr: Tr;
  connect: () => void;
  tasks: Task[];
  complete: (t: Task) => void;
  edit: (t: Task) => void;
}) {
  const [reverse, flip] = useState(false);
  const [tags, tab] = useState(false);
  const [filter, set] = useState("");
  const [query, search] = useState("");
  const { prefs, loading, sprintError } = state;
  const labels = reasons(tr);
  const home = page === "home",
    gh = page === "github";
  const sprint = !home && !gh && !tags;
  const groups = [
    tr("Reviews requested from me", "Relectures demandées"),
    tr("Reviews on my PRs", "Retours sur mes PR"),
    tr("Issues", "Tickets"),
    tr("Other mentions", "Autres mentions"),
  ];
  const mine = tr("My tags", "Mes mentions");
  const date = (n: number) =>
    new Date(n).toLocaleString(p.lang, {
      timeZone: p.zone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const data = (
    home
      ? homeRows(rows)
      : rows.filter((r) => r.source === page && !!r.ticket === sprint)
  )
    .filter((r) =>
      [
        r.title,
        r.task?.origin?.place,
        r.task?.origin?.actor,
        r.task?.origin?.summary,
        r.task?.external_id,
        r.ticket?.sprint,
        r.ticket?.people,
        r.ticket?.tags,
        r.ticket?.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) => (reverse ? a.at - b.at : b.at - a.at));
  function card(r: Entry) {
    const o = r.task?.origin,
      t = r.ticket;
    const known =
      t && tasks.some((x) => x.source === "clickup" && x.external_id === t.id);
    const Icon = r.source === "github" ? GitPullRequest : Layers;
    const action = o ? labels[o.pending ? "review" : o.reason] : labels.sprint;
    return (
      <article key={r.id} className="entry">
        <div className="line">
          <Icon size={15} />
          <span>{sourceNames[r.source]}</span>
          <b>{action}</b>
          <time className={r.late ? "late" : ""} title={date(r.at)}>
            {r.late
              ? r.late +
                tr(
                  r.late === 1 ? " day late" : " days late",
                  r.late === 1 ? " jour de retard" : " jours de retard",
                )
              : date(r.at)}
          </time>
        </div>
        <a target="_blank" rel="noreferrer" href={o?.url || t?.url}>
          {r.title} <ArrowUpRight size={15} />
        </a>
        {o && (
          <>
            <p className="contextLine">
              {r.source === "github" ? r.task?.external_id : o.place} ·{" "}
              {p.lang === "fr" && r.source === "github"
                ? (
                    { open: "ouvert", draft: "brouillon" } as Record<
                      string,
                      string
                    >
                  )[o.status] || o.status
                : o.status}
              {o.diff && " · " + o.diff}
              {o.actor && " · @" + o.actor}
              {!!r.late && " · " + date(r.at)}
            </p>
            {o.summary && <p className="excerpt">{o.summary}</p>}
          </>
        )}
        {t && (
          <>
            <p>
              <i style={{ backgroundColor: t.color }} />
              {t.status} · {t.sprint} ·{" "}
              {t.people.join(", ") || tr("Unassigned", "Non attribuée")} ·{" "}
              {tr("Due", "Échéance")} {t.due || "—"}
            </p>
            <p>
              <span
                className={
                  ["high", "urgent"].includes(t.priority) ? "late" : ""
                }
              >
                {tr("Priority", "Priorité")}{" "}
                {p.lang === "fr"
                  ? (
                      {
                        normal: "normale",
                        high: "haute",
                        urgent: "urgente",
                        low: "basse",
                      } as Record<string, string>
                    )[t.priority] || "—"
                  : t.priority || "—"}
              </span>
              {[
                t.estimate,
                ...t.tags.map((x) => "#" + x),
                r.late ? date(r.at) : "",
              ]
                .filter(Boolean)
                .map((x, i) => (
                  <span key={i}> · {x}</span>
                ))}
              {t.parent && (
                <>
                  {" "}
                  ·{" "}
                  <a
                    href={
                      "https://app.clickup.com/t/" +
                      encodeURIComponent(t.parent)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Parent ↗ {t.parent}
                  </a>
                </>
              )}
            </p>
          </>
        )}
        <div className="rowActions">
          {r.task ? (
            <>
              <button
                className="icon"
                title={tr("Complete ", "Terminer ") + r.title}
                onClick={() => complete(r.task!)}
              >
                <Check size={16} />
              </button>
              <button
                className="icon"
                title={tr("Edit ", "Modifier ") + r.title}
                onClick={() => edit(r.task!)}
              >
                •••
              </button>
            </>
          ) : (
            t && (
              <button
                disabled={known || !!state.adding}
                className="soft"
                onClick={() => state.add(t)}
              >
                {known ? <Check size={15} /> : <Plus size={15} />}
                {known
                  ? tr("In my tasks", "Dans mes tâches")
                  : tr("Add to my tasks", "Ajouter à mes tâches")}
              </button>
            )
          )}
        </div>
      </article>
    );
  }
  function section(
    name: string,
    items: Entry[],
    late = false,
    preview = false,
  ) {
    return (
      <section key={name}>
        <h2 className={late ? "late" : ""}>
          {name} <span className="count">{items.length}</span>
        </h2>
        {items.length ? (
          <div className={prefs.cards ? "cards" : "compact"}>
            {items.slice(0, preview ? 3 : undefined).map(card)}
          </div>
        ) : (
          <p>{tr("No matching items", "Aucun résultat")}</p>
        )}
      </section>
    );
  }
  const visible = data.filter((r) => !filter || filter === r.source);
  return (
    <div className="inbox">
      {page === "clickup" && (
        <div className="tabs">
          <button aria-pressed={!tags} onClick={() => tab(false)}>
            Sprints · {rows.filter((r) => r.ticket).length}
          </button>
          <button aria-pressed={tags} onClick={() => tab(true)}>
            {mine} ·{" "}
            {rows.filter((r) => r.source === "clickup" && !r.ticket).length}
          </button>
        </div>
      )}
      <div className="tools">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label={tr("Search inbox", "Rechercher dans la boîte")}
            placeholder={tr("Search inbox", "Rechercher")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {(home || gh) && (
          <select
            aria-label={tr("Filter", "Filtrer")}
            value={filter}
            onChange={(e) => set(e.target.value)}
          >
            <option value="">
              {home
                ? tr("All sources", "Toutes les sources")
                : tr("All groups", "Tous les groupes")}
            </option>
            {home
              ? Object.entries(sourceNames).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))
              : groups.map((g, i) => (
                  <option key={i} value={i}>
                    {g} ({data.filter((r) => r.group === i).length})
                  </option>
                ))}
          </select>
        )}
        <div className="grow" />
        <button className="soft" onClick={() => flip(!reverse)}>
          <ArrowDownUp size={15} />
          {reverse ? tr("Oldest", "Anciens") : tr("Newest", "Récents")}
        </button>
        <button
          className="soft"
          aria-pressed={!prefs.cards}
          title={tr("List", "Liste")}
          onClick={() => save({ ...prefs, cards: false })}
        >
          <List size={16} />
        </button>
        <button
          className="soft"
          aria-pressed={prefs.cards}
          title={tr("Cards", "Cartes")}
          onClick={() => save({ ...prefs, cards: true })}
        >
          <LayoutGrid size={16} />
        </button>
      </div>
      {(["github", "clickup"] as const).map(
        (s) =>
          (home || page === s) &&
          state.disconnected(s) && (
            <button className="soft" key={s} onClick={connect}>
              {tr("Connect", "Connecter")} {sourceNames[s]}
            </button>
          ),
      )}
      {(sprint || home) &&
        filter !== "github" &&
        (loading ? (
          <p aria-live="polite">
            {tr("Loading sprints…", "Chargement des sprints…")}
          </p>
        ) : null)}
      {sprint && !sprintError && <Filters state={state} save={save} tr={tr} />}
      {home ? (
        <>
          {section(
            tr("Overdue", "En retard"),
            visible
              .filter((r) => r.late)
              .sort((a, b) => b.late - a.late || a.at - b.at),
            true,
          )}
          {section(
            tr("Today", "Aujourd’hui"),
            visible.filter((r) => !r.late && r.today),
          )}
          {filter !== "github" &&
            !sprintError &&
            !loading &&
            section(
              tr("Sprint picks", "Sélection du sprint"),
              visible.filter((r) => r.ticket && !r.late && !r.today),
              false,
              true,
            )}
        </>
      ) : gh ? (
        groups.map(
          (g, i) =>
            (!filter || filter === String(i)) &&
            section(
              g,
              data.filter((r) => r.group === i),
            ),
        )
      ) : tags ? (
        section(mine, data)
      ) : (
        !loading &&
        !sprintError &&
        section(tr("Sprint tasks", "Tâches du sprint"), data)
      )}
    </div>
  );
}
