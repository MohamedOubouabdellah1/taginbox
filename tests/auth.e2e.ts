import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
const site = "http://127.0.0.1:3408";
test("mock Supabase PKCE, server-only provider token, authenticated writes and logout", async ({
  page,
  context,
}) => {
  const user = {
    id: crypto.randomUUID(),
    email: "alex@example.com",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
  };
  const encode = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const jwt =
    encode({ alg: "HS256" }) +
    "." +
    encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }) +
    ".dGVzdA";
  let challenge = "",
    verified = false,
    inserted = false;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, site);
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const data = raw ? JSON.parse(raw) : {};
    res.setHeader("Content-Type", "application/json");
    function reply(result: unknown) {
      res.end(JSON.stringify(result));
    }
    if (url.pathname === "/auth/v1/otp") {
      challenge = data.code_challenge;
      return reply({});
    }
    if (url.pathname === "/auth/v1/token") {
      verified =
        !!challenge &&
        challenge ===
          createHash("sha256").update(data.code_verifier).digest("base64url");
      return reply({
        user,
        token_type: "bearer",
        expires_in: 3600,
        access_token: jwt,
        refresh_token: "test-refresh",
        provider_token: "must-never-leave-server",
      });
    }
    if (url.pathname === "/auth/v1/user") return reply(user);
    if (url.pathname === "/auth/v1/logout") return reply({});
    if (url.pathname === "/rest/v1/todos" && req.method === "POST") {
      inserted =
        data.user_id === user.id &&
        data.title === "New note" &&
        req.headers.authorization === "Bearer " + jwt;
      return reply([{ id: data.id }]);
    }
    return reply([]);
  });
  await new Promise<void>((resolve) =>
    server.listen(3409, "127.0.0.1", resolve),
  );
  try {
    await page.goto(site);
    const login = await page.request.post(site + "/api/login", {
      headers: { origin: site },
      data: { github: true },
    });
    const url = new URL((await login.json()).url);
    expect(url.searchParams.get("provider")).toBe("github");
    expect(url.searchParams.get("redirect_to")).toContain(
      site + "/auth/callback",
    );
    await page.getByLabel("Email", { exact: true }).fill(user.email);
    await page.getByText("Email me a sign-in link").click();
    await expect(page.getByText(/Check your email/)).toBeVisible();
    await page.goto(site + "/auth/callback?code=example");
    await expect(page.getByText(user.email)).toBeVisible();
    expect(verified).toBe(true);
    const cookies = await context.cookies();
    expect(cookies.every((c) => c.httpOnly)).toBeTruthy();
    expect(JSON.stringify(cookies)).not.toContain("must-never");
    const res = await page.request.get(site + "/api/planner");
    expect(await res.text()).not.toContain("must-never");
    expect(
      (
        await page.request.post(site + "/api/planner", {
          headers: { origin: "http://localhost:9999" },
          data: { op: "logout" },
        })
      ).status(),
    ).toBe(403);
    for (const headers of [
      { origin: site, "x-owner": crypto.randomUUID() },
      { origin: "http://localhost:9999", "x-owner": user.id },
    ]) {
      const response = await page.request.post(site + "/api/sprints", {
        headers,
        data: { prefs: {} },
      });
      expect(response.status()).toBe(headers.origin === site ? 401 : 403);
    }
    await page.keyboard.press("n");
    await page.getByLabel("Title").fill("New note");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add task" })
      .click();
    await expect.poll(() => inserted).toBe(true);
    await page.getByText("Settings").click();
    await page.getByText("Sign out").click();
    await expect(page.getByText("Continue with GitHub")).toBeVisible();
    expect((await page.request.get(site + "/api/planner")).status()).toBe(401);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
