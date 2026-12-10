// Entry point of the all-in-one Docker image (see /Dockerfile).
// 1. Applies pending database migrations.
// 2. Starts the API (with the review worker inside it) on an internal port.
// 3. Starts the web app on $PORT; it is the only public service and proxies to the API.
// If either process stops, the other is stopped too, so the host restarts the container.
const { spawn, spawnSync } = require("child_process");
const path = require("path");

const apiDir = path.join(__dirname, "..", "apps", "api");
const webDir = process.env.WEB_DIR || "/web/apps/web";
const apiPort = process.env.API_PORT || "4000";
const port = process.env.PORT || "3000";

const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], { cwd: apiDir, stdio: "inherit" });
if (migrate.status !== 0) {
  console.error("Database migration failed, not starting.");
  process.exit(migrate.status || 1);
}

const children = [
  spawn("node", ["dist/index.js"], {
    cwd: apiDir,
    stdio: "inherit",
    env: { ...process.env, PORT: apiPort },
  }),
  // The web server gets no secrets: it only serves pages and forwards requests to the API
  spawn("node", ["server.js"], {
    cwd: webDir,
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: port,
      HOSTNAME: "0.0.0.0",
    },
  }),
];

let exiting = false;
function stopAll(code) {
  if (exiting) return;
  exiting = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  // Give the API time to finish in-flight jobs, then force exit
  setTimeout(() => process.exit(code), 25_000).unref();
}

for (const child of children) {
  child.on("exit", (code, signal) => {
    if (!exiting) console.error(`A process stopped (code ${code}, signal ${signal}); shutting down.`);
    stopAll(code ?? 1);
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) process.exit(process.exitCode);
  });
}

process.on("SIGTERM", () => stopAll(0));
process.on("SIGINT", () => stopAll(0));
