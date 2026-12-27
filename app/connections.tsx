import { useEffect, useState } from "react";
import { z } from "zod";
import { ExternalLink, RotateCcw } from "lucide-react";
const reply = z.object({
  sources: z.array(
    z.object({
      source: z.enum(["github", "clickup"]),
      available: z.boolean(),
      oauth: z.boolean(),
      login: z.string().nullable(),
      expired: z.boolean(),
      syncing: z.boolean(),
      syncedAt: z.string().nullable(),
    }),
  ),
  install: z.string().startsWith("https://github.com/").nullable(),
});
export const sourceNames = { github: "GitHub", clickup: "ClickUp" };
const tokenPages = {
  github:
    "https://github.com/settings/tokens/new?scopes=repo&description=TagInbox",
  clickup: "https://app.clickup.com/settings/apps",
};
export default function Connections({
  owner,
  notice,
  tr,
  time,
  onSynced,
}: {
  owner: string;
  notice: string;
  tr: (en: string, fr: string) => string;
  time: (n: number) => string;
  onSynced: () => Promise<void>;
}) {
  const [data, set] = useState<z.infer<typeof reply>>();
  const [state, mark] = useState<"" | "busy" | "error">("");
  const [leaving, confirm] = useState("");
  async function load() {
    const res = await fetch("/api/connections", { cache: "no-store" });
    if (!res.ok) throw Error();
    set(reply.parse(await res.json()));
  }
  useEffect(() => {
    const attempt = () => load().catch(() => mark("error"));
    attempt();
    const id = setInterval(attempt, 5000);
    return () => clearInterval(id);
  }, []);
  async function act(body: object) {
    mark("busy");
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-owner": owner },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error();
      const { url } = z
        .object({ url: z.url().optional() })
        .parse(await res.json());
      if (url) return location.assign(url);
      confirm("");
      await Promise.all([load(), onSynced()]);
      mark("");
    } catch {
      mark("error");
    }
  }
  const busy = state === "busy";
  return (
    <div className="links">
      {notice === "connected" && (
        <p role="status">
          {tr(
            "Connected. Importing your last 14 days; this can take a few minutes.",
            "Connecté. Import des 14 derniers jours ; cela peut prendre quelques minutes.",
          )}
        </p>
      )}
      {notice === "failed" && (
        <p className="danger" role="alert">
          {tr(
            "The connection was not completed. Try again.",
            "La connexion n’a pas abouti. Réessayez.",
          )}
        </p>
      )}
      {!data && !state && <p>…</p>}
      {data?.sources.map((s) => (
        <section key={s.source}>
          <div>
            <strong>{sourceNames[s.source]}</strong>
            <small className={s.expired ? "danger" : ""}>
              {!s.available
                ? tr(
                    "Not set up on this server yet",
                    "Pas encore configuré sur ce serveur",
                  )
                : !s.login
                  ? tr("Not connected", "Non connecté")
                  : s.expired
                    ? tr(
                        "Access expired. Reconnect to keep receiving tags.",
                        "Accès expiré. Reconnectez-vous pour recevoir vos mentions.",
                      )
                    : s.login +
                      " · " +
                      (s.syncing
                        ? tr("syncing…", "synchronisation…")
                        : s.syncedAt
                          ? tr("synced ", "synchronisé ") +
                            time(Date.parse(s.syncedAt))
                          : tr(
                              "first sync pending",
                              "première synchro à venir",
                            ))}
            </small>
          </div>
          {s.available && s.oauth && (!s.login || s.expired) && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => act({ op: "connect", source: s.source })}
            >
              {s.login
                ? tr("Reconnect", "Reconnecter")
                : tr("Connect", "Connecter")}
            </button>
          )}
          {s.available && s.login && (
            <button
              className={"soft " + (leaving === s.source ? "danger" : "")}
              disabled={busy}
              onClick={() =>
                leaving === s.source
                  ? act({ op: "disconnect", source: s.source })
                  : confirm(s.source)
              }
            >
              {leaving === s.source
                ? tr("Confirm", "Confirmer")
                : tr("Disconnect", "Déconnecter")}
            </button>
          )}
          {s.available && (!s.login || s.expired) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const token = String(new FormData(form).get("token")).trim();
                form.reset();
                act({ op: "token", source: s.source, token });
              }}
            >
              <label>
                {tr("Personal token", "Jeton personnel")}
                <input
                  type="password"
                  name="token"
                  required
                  autoComplete="off"
                  placeholder={s.source === "clickup" ? "pk_…" : "ghp_…"}
                />
              </label>
              <a href={tokenPages[s.source]} target="_blank" rel="noreferrer">
                <ExternalLink size={15} />
                {tr("Create a token on ", "Créer un jeton sur ") +
                  sourceNames[s.source]}
              </a>
              <small>
                {tr(
                  "It gives the same access as your account, is stored encrypted and is only used to read your tags. After disconnecting, delete it there too.",
                  "Il donne le même accès que votre compte, est stocké chiffré et sert uniquement à lire vos mentions. Après déconnexion, supprimez-le aussi là-bas.",
                )}
              </small>
              <button className="primary" disabled={busy}>
                {tr("Connect with token", "Connecter avec le jeton")}
              </button>
            </form>
          )}
        </section>
      ))}
      {data?.install &&
        data.sources.some((s) => s.source === "github" && s.login) && (
          <a href={data.install} target="_blank" rel="noreferrer">
            <ExternalLink size={15} />
            {tr(
              "Choose which GitHub repositories are covered",
              "Choisir les dépôts GitHub suivis",
            )}
          </a>
        )}
      {state === "error" && (
        <p className="danger" role="alert">
          {tr(
            "That did not work. Check the token and try again.",
            "Échec. Vérifiez le jeton et réessayez.",
          )}
        </p>
      )}
      {data?.sources.some((s) => s.login && !s.expired) && (
        <button
          className="soft"
          disabled={busy}
          onClick={() => act({ op: "sync" })}
        >
          <RotateCcw size={15} />
          {busy ? "…" : tr("Sync now", "Synchroniser")}
        </button>
      )}
    </div>
  );
}
