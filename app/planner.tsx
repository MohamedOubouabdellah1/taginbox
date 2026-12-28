"use client";
import { useEffect, useState, useRef } from "react";
import { z } from "zod";
import {
  apply,
  blank,
  command,
  snapshot,
  settings,
  type Command,
  type Task,
  type Settings,
} from "../lib/planner";
import { examples } from "../lib/demo";
import { Login } from "./login";
import Workspace from "./workspace";
import { LoaderCircle } from "lucide-react";
const remote = snapshot.extend({
  user: z.object({ id: z.uuid(), email: z.string() }),
});
const localKey = "taginbox-preview-v2";
type Model = {
  tasks: Task[];
  prefs: Settings;
  user: { id: string; email: string };
};
export default function Planner({
  demo,
  configured,
}: {
  demo: boolean;
  configured: boolean;
}) {
  const [model, update] = useState<Model>();
  const [status, set] = useState("loading");
  const [fr, language] = useState(false);
  const [error, fail] = useState(false);
  const [saved, time] = useState(0);
  const busy = useRef(false);
  const sends = useRef(0);
  const [pending, wait] = useState(false);
  useEffect(() => {
    async function load() {
      const french = navigator.language.startsWith("fr");
      language(french);
      const defaults = settings.parse({
        lang: french ? "fr" : "en",
        theme: "system",
        first: 1,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (demo) {
        const raw = localStorage.getItem(localKey);
        const data = raw
          ? snapshot.parse(JSON.parse(raw))
          : { tasks: examples(defaults), prefs: defaults };
        localStorage.setItem(localKey, JSON.stringify(data));
        update({
          ...data,
          prefs: data.prefs || defaults,
          user: { id: "local", email: "Alex Morgan" },
        });
      } else {
        if (!configured) {
          set("login");
          return;
        }
        const res = await fetch("/api/planner", { cache: "no-store" });
        if (res.status === 401) {
          set("login");
          return;
        }
        const data = remote.parse(await res.json());
        if (!data.prefs) {
          // Persist the browser zone before the first server-side sync.
          const created = await fetch("/api/planner", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-owner": data.user.id,
            },
            body: JSON.stringify({ op: "settings", prefs: defaults }),
          });
          if (!created.ok) throw Error();
        }
        update({ ...data, prefs: data.prefs || defaults });
      }
      time(Date.now());
      set("ready");
    }
    load().catch(() => set("error"));
  }, [configured, demo]);

  async function reload() {
    const seen = sends.current;
    const res = await fetch("/api/planner", { cache: "no-store" });
    if (!res.ok) throw Error();
    const data = remote.parse(await res.json());
    // An edit made while this was loading is newer than what it returned.
    if (busy.current || seen !== sends.current) return;
    update((m) =>
      m && m.user.id === data.user.id
        ? { ...m, tasks: data.tasks, prefs: data.prefs || m.prefs }
        : m,
    );
    time(Date.now());
  }
  const lang = model?.prefs.lang ?? (fr ? "fr" : "en");
  useEffect(() => {
    document.documentElement.lang = lang;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const theme = model?.prefs.theme || "system";
    function refresh() {
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    }
    refresh();
    media.addEventListener("change", refresh);
    return () => media.removeEventListener("change", refresh);
  }, [lang, model?.prefs.theme]);
  async function send(c: Command) {
    if (busy.current || !model) return false;
    c = command.parse(c);
    busy.current = true;
    sends.current++;
    wait(true);
    fail(false);
    const next = {
      ...model,
      tasks: apply(model.tasks, c),
      prefs: c.op === "settings" ? c.prefs : model.prefs,
    };
    update(next);
    try {
      if (demo)
        localStorage.setItem(
          localKey,
          JSON.stringify({ tasks: next.tasks, prefs: next.prefs }),
        );
      else {
        const res = await fetch("/api/planner", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-owner": model.user.id,
          },
          body: JSON.stringify(c),
        });
        if (res.status === 401) {
          update(undefined);
          set("login");
          return false;
        }
        if (!res.ok) throw Error();
        if (c.op === "logout") {
          location.replace("/");
          return true;
        }
      }
      time(Date.now());
      return true;
    } catch {
      update(model);
      fail(true);
      return false;
    } finally {
      busy.current = false;
      wait(false);
    }
  }
  if (status === "login")
    return <Login ready={configured} fr={fr} toggle={() => language(!fr)} />;
  if (status === "error")
    return (
      <main className="login">
        <section role="alert">
          {fr ? "Chargement impossible." : "Unable to load your tasks."}{" "}
          <button className="soft" onClick={() => location.reload()}>
            {fr ? "Réessayer" : "Retry"}
          </button>
        </section>
      </main>
    );
  if (!model)
    return (
      <main className="login">
        <LoaderCircle className="animate-spin" aria-label="Loading" />
      </main>
    );
  return (
    <Workspace
      {...model}
      demoAdd={(t) => {
        if (!demo || model.tasks.some((x) => x.external_id === t.id)) return;
        const task: Task = {
          ...blank(model.prefs, Date.now()),
          version: 1,
          title: t.title,
          due: t.due,
          source: "clickup",
          external_id: t.id,
          origin: {
            title: t.title,
            due: t.due,
            status: t.status,
            place: t.sprint,
            priority: "normal",
            reason: "sprint",
            closed: t.closed,
            actor: null,
            url: t.url,
            summary: "",
            taggedAt: new Date(t.updated).toISOString(),
          },
        };
        const next = { tasks: [...model.tasks, task], prefs: model.prefs };
        localStorage.setItem(localKey, JSON.stringify(next));
        update({ ...model, ...next });
      }}
      send={send}
      reload={reload}
      demo={demo}
      pending={pending}
      error={error}
      saved={saved}
    />
  );
}
