// Entry point of test.sh: runs every built example and the Axum app (inside the Rust container) against
// the API mock that runs on this host.
//   TARGET     the project folder that was built (it holds target/)
//   RUST_WORK  the same folder, for in-container.sh
import path from "node:path";
import { appChecks } from "./app-checks.mjs";
import { baseEnv, freePort, start, summary } from "./harness.mjs";
import { startMock } from "./mock-prawnwire.mjs";
import { scriptChecks } from "./script-checks.mjs";

const cwd = path.resolve(process.env.TARGET ?? ".");
const runner = path.resolve(import.meta.dirname, "in-container.sh");

const mock = await startMock();
let app;
let ok = false;
try {
  console.log("Example programs");
  await scriptChecks({ mock, cwd, runner });

  console.log("\nAxum app");
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  app = await start(runner, ["target/debug/axum_app"], { env: baseEnv(mock, { APP_URL: base, PORT: String(port) }), cwd, ready: /Listening on/ });
  await appChecks({ mock, base, leaked: [], logs: () => app.output });
} finally {
  await app?.stop();
  await mock.close();
  ok = summary();
}
process.exit(ok ? 0 : 1);
