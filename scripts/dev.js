// Starts the API (with the review worker inside it) and the web app in one terminal.
// No dependencies: just child processes. Ctrl+C stops both.
const { spawn } = require("child_process");
const path = require("path");

const apps = [
  { name: "api", dir: "apps/api", color: "\x1b[36m" },
  { name: "web", dir: "apps/web", color: "\x1b[35m" },
];

const children = apps.map(({ name, dir, color, port }) => {
  const child = spawn("npm run dev", {
    cwd: path.join(__dirname, "..", dir),
    shell: true,
    env: { ...process.env, PORT: port },
  });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on("data", (chunk) =>
      chunk
        .toString()
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => out.write(prefix + line + "\n"))
    );
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${prefix}exited (${code})`);
    stopAll();
  });
  return child;
});

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    else child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
