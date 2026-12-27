import { useState } from "react";
import { z } from "zod";
import Scenery from "./scenery";
export function Brand() {
  return (
    <div className="brand">
      <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="33" height="33" x="1.5" y="1.5" rx="10" fill="#7251ec" />
        <path
          d="m9 18 6 6 12-13"
          stroke="white"
          strokeWidth="3.7"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      TagInbox
    </div>
  );
}
export function Login({
  ready,
  fr,
  toggle,
}: {
  ready: boolean;
  fr: boolean;
  toggle: () => void;
}) {
  const tr = (a: string, b: string) => (fr ? b : a);
  const [state, set] = useState(
    location.search.includes("auth=failed") ? "error" : "",
  );
  async function login(body: object) {
    set("busy");
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      const data = z
        .union([
          z.object({ url: z.url() }),
          z.object({ sent: z.literal(true) }),
        ])
        .parse(await r.json());
      if ("url" in data) location.assign(data.url);
      else set("sent");
    } catch {
      set("error");
    }
  }
  return (
    <main className="login">
      <section>
        <div className="flex items-center justify-between">
          <Brand />
          <button className="soft" onClick={toggle}>
            {fr ? "English" : "Français"}
          </button>
        </div>
        <div className="art">
          <Scenery />
        </div>
        <h1>{tr("Welcome to TagInbox", "Bienvenue sur TagInbox")}</h1>
        {ready ? (
          <>
            <p>
              {tr(
                "Sign in or create your account.",
                "Connectez-vous ou créez votre compte.",
              )}
            </p>
            <button
              disabled={state === "busy"}
              className="github"
              onClick={() => login({ github: true })}
            >
              {tr("Continue with GitHub", "Continuer avec GitHub")}
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                login({ email: new FormData(e.currentTarget).get("email") });
              }}
            >
              <label>
                Email
                <input
                  type="email"
                  required
                  name="email"
                  autoComplete="email"
                  placeholder="alex@example.com"
                />
              </label>
              <button disabled={state === "busy"} className="primary w-full">
                {tr("Email me a sign-in link", "Recevoir un lien de connexion")}
              </button>
            </form>
            <p role="status">
              {state === "sent"
                ? tr(
                    "Check your email. Open the link in this browser.",
                    "Consultez vos e-mails et ouvrez le lien dans ce navigateur.",
                  )
                : state === "error"
                  ? tr(
                      "Sign-in failed. Request a fresh link or try again.",
                      "Échec de la connexion. Demandez un nouveau lien ou réessayez.",
                    )
                  : state === "busy"
                    ? "…"
                    : ""}
            </p>
          </>
        ) : (
          <p>
            {tr(
              "Connect Supabase to enable sign-in. For a local preview, see the README.",
              "Configurez Supabase pour activer la connexion. Pour un aperçu local, consultez le README.",
            )}
          </p>
        )}
      </section>
    </main>
  );
}
