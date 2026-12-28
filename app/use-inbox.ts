import { useEffect, useRef, useState } from "react";
import { selection, type Settings } from "../lib/planner";
import { demoBoard } from "../lib/demo";
import { selected, matches, type Board, type Ticket } from "../lib/inbox";
import type { Result } from "../lib/refresh";
import { sourceNames } from "./connections";

type Source = keyof typeof sourceNames;
type Report = Result & { source: Source };
type Tr = (a: string, b: string) => string;
export function useInbox(
  owner: string,
  p: Settings,
  reload: () => Promise<void>,
  demoAdd: (t: Ticket) => void,
  tr: Tr,
) {
  const demo = owner === "local";
  const prefs = selection.parse(p.inbox || {});
  const [board, setBoard] = useState<Board>({ lists: [], tasks: [] });
  const [reports, report] = useState<Report[]>();
  const [loading, load] = useState(true);
  const [readAt, stamp] = useState(0);
  const [issue, problem] = useState(0);
  const [busy, mark] = useState(false);
  const [bad, fail] = useState(false);
  const [adding, addId] = useState("");
  const working = useRef(false);
  const request = useRef(0);
  const lastRead = useRef(0);
  const post = (path: string, body: object) =>
    fetch("/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-owner": owner },
      body: JSON.stringify(body),
    });
  async function read() {
    const n = ++request.current;
    lastRead.current = Date.now();
    load(true);
    try {
      let value: Board;
      if (demo) {
        value = demoBoard(p);
        const chosen = selected(value.lists, prefs);
        value.tasks = value.tasks.filter(
          (t) => chosen.some((l) => l.name === t.sprint) && matches(t, prefs),
        );
      } else {
        const res = await post("sprints", { prefs });
        if (!res.ok) throw res.status;
        value = await res.json();
      }
      if (n === request.current) {
        setBoard(value);
        stamp(Date.now());
        problem(0);
      }
    } catch (e) {
      if (n === request.current) {
        problem(typeof e === "number" ? e : 503);
        setBoard({ lists: [], tasks: [] });
      }
    } finally {
      if (n === request.current) load(false);
    }
  }
  async function add(t: Ticket) {
    if (adding) return;
    addId(t.id);
    fail(false);
    try {
      if (demo) demoAdd(t);
      else {
        const res = await post("sprints", { prefs, add: t.id });
        if (!res.ok) throw Error();
        await reload();
      }
    } catch {
      fail(true);
    } finally {
      addId("");
    }
  }
  async function sync(force = false) {
    if (working.current || (!force && document.hidden)) return;
    working.current = true;
    mark(true);
    fail(false);
    try {
      const pull = async () => {
        if (demo) {
          report(
            (["github", "clickup"] as const).map((source) => ({
              source,
              state: "ok",
              at: new Date().toISOString(),
              count: 0,
            })),
          );
          return;
        }
        const res = await post("connections", { op: "sync", force });
        if (!res.ok) throw Error();
        report((await res.json()).results || []);
        await reload();
      };
      const results = await Promise.allSettled([pull(), force ? read() : null]);
      if (results.some((r) => r.status === "rejected")) fail(true);
    } catch {
      fail(true);
    } finally {
      working.current = false;
      mark(false);
    }
  }
  const signature = JSON.stringify([
    owner,
    p.zone,
    prefs.lists,
    prefs.statuses,
    prefs.who,
  ]);
  useEffect(() => {
    const timer = setTimeout(() => void read(), demo ? 0 : 150);
    const poll = setInterval(() => {
      if (!demo && !document.hidden && Date.now() - lastRead.current >= 50000)
        void read();
    }, 60000);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      request.current++;
    };
  }, [signature]);
  useEffect(() => {
    if (demo) return;
    void sync();
    const timer = setInterval(() => void sync(), 60000);
    return () => clearInterval(timer);
  }, [owner]);
  const messages = {
    partial: tr(
      "Some items inaccessible · check access",
      "Éléments inaccessibles · vérifiez vos droits",
    ),
    expired: tr("Access expired · reconnect", "Accès expiré · reconnecter"),
    limited: tr(
      "Rate limited · retry later",
      "Quota atteint · réessayez plus tard",
    ),
    failed: tr("Refresh failed · retry", "Échec · réessayer"),
    busy: tr("Already syncing", "Déjà en cours"),
    recent: tr("Skipped · recently synced", "Ignoré · synchro récente"),
  };
  const summary = reports
    ?.map(
      (r) =>
        sourceNames[r.source] +
        (r.source === "clickup" ? tr(" tags", " mentions") : "") +
        " · " +
        (r.state === "ok"
          ? r.count +
            tr(" new", " nouveautés") +
            " · " +
            new Date(r.at!).toLocaleTimeString(p.lang, {
              timeZone: p.zone,
              hour: "2-digit",
              minute: "2-digit",
            })
          : messages[r.state]),
    )
    .join("     ");
  const sprintError =
    issue === 403
      ? messages.expired
      : issue === 429
        ? messages.limited
        : issue === 404
          ? tr("Connect ClickUp", "Connecter ClickUp")
          : issue
            ? messages.failed
            : "";
  return {
    board,
    loading,
    sprintError,
    summary:
      reports?.length === 0
        ? tr("No connected sources", "Aucune source connectée")
        : [
            summary,
            reports && readAt && !issue && !loading
              ? "Sprints · " +
                board.tasks.length +
                tr(" matching", " résultats") +
                " · " +
                new Date(readAt).toLocaleTimeString(p.lang, {
                  timeZone: p.zone,
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : null,
          ]
            .filter(Boolean)
            .join("     "),
    refresh: () => sync(true),
    busy,
    bad,
    add,
    adding,
    prefs,
    disconnected: (source: Source) =>
      reports &&
      !reports.some((r) => r.source === source && r.state !== "expired"),
    count:
      reports?.filter((r) => r.state !== "expired").length ?? (demo ? 2 : 0),
  };
}
export type InboxState = ReturnType<typeof useInbox>;
