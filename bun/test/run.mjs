// Entry point of test.sh for a project with example scripts and an app. Environment:
//   RUNNER   the command that runs a script file (node_modules/.bin/tsx, node or bun)
//   EXT      ts or js
//   TARGET   the project folder to test (it holds examples/, src/ and node_modules/)
import path from "node:path";
import { appChecks } from "./app-checks.mjs";
import { baseEnv, freePort, start, summary } from "./harness.mjs";
import { startMock } from "./mock-prawnwire.mjs";
import { scriptChecks } from "./script-checks.mjs";

const cwd = path.resolve(process.env.TARGET ?? ".");
const requested = process.env.RUNNER ?? "node";
// A bare command name (node, bun) is looked up on PATH; a relative path is taken from the project folder.
const runner = requested.includes("/") ? path.resolve(cwd, requested) : requested;
const ext = process.env.EXT ?? "js";

const mock = await startMock();
let app;
let ok = false;
try {
  console.log("Example scripts");
  await scriptChecks({ mock, cwd, runner, ext });

  console.log("\nApp routes");
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  app = await start(runner, [`src/index.${ext}`], { env: baseEnv(mock, { APP_URL: base, PORT: String(port) }), cwd, ready: /Listening on/ });
  await appChecks({ mock, base, leaked: [], logs: () => app.output });
} finally {
  await app?.stop();
  await mock.close();
  ok = summary();
}
process.exit(ok ? 0 : 1);
