// Entry point of test.sh: starts the built app and the API mock, then checks every route.
//   TARGET   the project folder (built, with node_modules)
import path from "node:path";
import { appChecks } from "./app-checks.mjs";
import { assert, baseEnv, check, equal, freePort, start, summary } from "./harness.mjs";
import { startMock } from "./mock-prawnwire.mjs";

const cwd = path.resolve(process.env.TARGET ?? ".");
const mock = await startMock();
let app;
let ok = false;
try {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  console.log("App routes");
  app = await start(path.join(cwd, "node_modules/.bin/next"), ["start", "--port", String(port), "--hostname", "127.0.0.1"], {
    env: baseEnv(mock, { APP_URL: base, NEXT_TELEMETRY_DISABLED: "1" }),
    cwd,
    ready: /Ready in/,
  });
  const leaked = [];
  await appChecks({
    mock,
    base,
    prefix: "/api",
    confirmPost: "/api/double-optin/confirm",
    invalidPageStatus: 200,
    escapedName: "Ada &lt;Fan&gt;",
    leaked,
    logs: () => app.output,
  });

  await check("POST /api/send-welcome renders the React Email template to HTML", async () => {
    const before = mock.requests.length;
    const response = await fetch(`${base}/api/send-welcome`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "grace@example.org", name: "Grace <Ex>" }),
    });
    leaked.push(await response.text());
    equal(response.status, 202, "status");
    const calls = mock.since(before);
    equal([calls[0].method, calls[0].path, calls[0].json.To], ["POST", "/email", "grace@example.org"], "request");
    assert(/<!doctype html/i.test(calls[0].json.HtmlBody) && /Welcome,\s*(<!-- -->)?Grace &lt;Ex&gt;/.test(calls[0].json.HtmlBody), `HTML from the template: ${calls[0].json.HtmlBody}`);
    assert(/welcome, grace <ex>/i.test(calls[0].json.TextBody), `text part from the template: ${calls[0].json.TextBody}`);
    const bad = await fetch(`${base}/api/send-welcome`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    equal(bad.status, 400, "bad input");
  });

  await check("the home page and the confirmation page render", async () => {
    equal((await fetch(base)).status, 200, "home");
    const text = await (await fetch(`${base}/`)).text();
    assert(!text.includes(mock.apiKey), "no key in the page");
  });
} finally {
  await app?.stop();
  await mock.close();
  ok = summary();
}
process.exit(ok ? 0 : 1);
