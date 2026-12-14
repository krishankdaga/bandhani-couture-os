/**
 * Short commands for running Couture OS on your own computer:
 *
 *   npm run setup   first time, and after pulling new code (safe to repeat)
 *   npm run up      start the database and the website
 *   npm run down    stop the website and the database
 *
 * Uses only Node built-ins, so `npm run setup` works on a fresh clone.
 */
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";

const ENV_FILE = ".env";
const LOCK_FILE = ".next-dev.lock"; // written by scripts/start-dev.mjs
const PORT = process.env.PORT || "3000";

const say = (message) => console.log(`\x1b[35m›\x1b[0m ${message}`);
const done = (message) => console.log(`\x1b[32m✓\x1b[0m ${message}`);
function fail(message) {
  console.error(`\x1b[31m✗\x1b[0m ${message}`);
  process.exit(1);
}

function run(command, args, { quiet = false, allowFail = false } = {}) {
  const result = spawnSync(command, args, { stdio: quiet ? "pipe" : "inherit", encoding: "utf8" });
  if (result.error?.code === "ENOENT" && !allowFail) fail(`\`${path.basename(command)}\` is not installed or not on your PATH.`);
  if (result.status !== 0 && !allowFail) fail(`\`${path.basename(command)} ${args.join(" ")}\` failed.${quiet ? `\n${result.stderr || result.stdout}` : ""}`);
  return result;
}

// ------------------------------------------------------------------ PostgreSQL
// Homebrew's postgresql@15 is "keg-only", so its tools may not be on PATH.
const brew = spawnSync("brew", ["--prefix"], { encoding: "utf8" });
const BREW = brew.status === 0 ? brew.stdout.trim() : null;
const PG_BIN = BREW && existsSync(path.join(BREW, "opt/postgresql@15/bin")) ? path.join(BREW, "opt/postgresql@15/bin") : null;
const PG_DATA = process.env.PGDATA || (BREW ? path.join(BREW, "var/postgresql@15") : null);
const PG_LOG = BREW ? path.join(BREW, "var/log/postgresql@15.log") : path.join(tmpdir(), "postgresql.log");
const pg = (tool) => (PG_BIN ? path.join(PG_BIN, tool) : tool);

function readEnv() {
  if (!existsSync(ENV_FILE)) return null;
  const values = {};
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return values;
}

function database(env) {
  if (!env?.DATABASE_URL) fail("DATABASE_URL is missing from .env.");
  const url = new URL(env.DATABASE_URL);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local = ["localhost", "127.0.0.1", "::1"].includes(host);
  const args = ["-h", host, "-p", url.port || "5432", ...(url.username ? ["-U", decodeURIComponent(url.username)] : [])];
  return { name: decodeURIComponent(url.pathname.slice(1)), host, local, args };
}

function startDatabase(db) {
  if (!db.local) return say(`Using the database at ${db.host}.`);
  if (run(pg("pg_isready"), ["-q", ...db.args.slice(0, 4)], { quiet: true, allowFail: true }).status === 0) return say("Database is already running.");
  if (!PG_DATA || !existsSync(PG_DATA)) fail("PostgreSQL 15 is not installed. Install it with: brew install postgresql@15");
  say("Starting the database...");
  run(pg("pg_ctl"), ["-D", PG_DATA, "-l", PG_LOG, "-w", "start"], { quiet: true });
}

function stopDatabase(db) {
  if (!db.local) return;
  if (!PG_DATA || run(pg("pg_ctl"), ["-D", PG_DATA, "status"], { quiet: true, allowFail: true }).status !== 0) return say("Database is not running.");
  say("Stopping the database...");
  run(pg("pg_ctl"), ["-D", PG_DATA, "-w", "stop"], { quiet: true });
}

function ensureDatabaseExists(db) {
  const literal = db.name.replace(/'/g, "''");
  const found = run(pg("psql"), [...db.args, "-d", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname = '${literal}'`], { quiet: true });
  if (found.stdout.trim() === "1") return;
  say(`Creating the database "${db.name}"...`);
  run(pg("createdb"), [...db.args, db.name], { quiet: true });
}

function userCount(db) {
  const result = run(pg("psql"), [...db.args, "-d", db.name, "-tAc", 'SELECT count(*) FROM "User"'], { quiet: true, allowFail: true });
  return result.status === 0 ? Number(result.stdout.trim()) : 0;
}

// ------------------------------------------------------------------ .env
function ensureEnvFile() {
  if (!existsSync(ENV_FILE)) {
    copyFileSync(".env.example", ENV_FILE);
    chmodSync(ENV_FILE, 0o600);
    writeFileSync(ENV_FILE, readFileSync(ENV_FILE, "utf8").replace("YOUR_MAC_USERNAME", () => userInfo().username));
    say("Created .env from .env.example.");
  }
  const secret = readEnv().AUTH_SECRET ?? "";
  if (secret.length < 32 || secret.startsWith("replace-with")) {
    const line = `AUTH_SECRET="${randomBytes(48).toString("base64")}"`;
    const text = readFileSync(ENV_FILE, "utf8");
    writeFileSync(ENV_FILE, /^AUTH_SECRET=.*$/m.test(text) ? text.replace(/^AUTH_SECRET=.*$/m, () => line) : `${text.trimEnd()}\n${line}\n`);
    say("Generated a strong AUTH_SECRET in .env.");
  }
  return readEnv();
}

// ------------------------------------------------------------------ website
function runningWebsitePid() {
  const pid = existsSync(LOCK_FILE) ? Number(readFileSync(LOCK_FILE, "utf8")) : 0;
  if (!Number.isInteger(pid) || pid <= 0) return 0;
  // Only ever stop our own dev launcher, never a process that reused the PID.
  const ps = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  return ps.status === 0 && /start-dev\.mjs/.test(ps.stdout) ? pid : 0;
}

async function stopWebsite() {
  const pid = runningWebsitePid();
  if (!pid) return say("Website is not running.");
  say("Stopping the website...");
  process.kill(pid, "SIGTERM");
  for (let waited = 0; waited < 15000 && runningWebsitePid(); waited += 250) await new Promise((resolve) => setTimeout(resolve, 250));
}

// ------------------------------------------------------------------ commands
async function setup() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 20) fail(`Node.js 20 or newer is needed (you have ${process.versions.node}).`);

  say("Installing packages...");
  run("npm", ["install", "--no-audit", "--no-fund"]);
  const db = database(ensureEnvFile());
  startDatabase(db);
  if (db.local) ensureDatabaseExists(db);
  say("Updating the database tables...");
  run("npx", ["prisma", "migrate", "deploy"], { quiet: true });
  run("npx", ["prisma", "generate"], { quiet: true });
  // The seed resets demo passwords, so only load it into an empty database.
  if (!db.local) say("Remote database: if it is new, load demo data with `npm run seed`.");
  else if (userCount(db) === 0) {
    say("Loading demo data...");
    run("npm", ["run", "--silent", "seed"]);
  }
  done("Setup complete. Start the website with: npm run up");
}

async function up() {
  const env = readEnv();
  if (!env || !existsSync("node_modules")) fail("Run `npm run setup` first.");
  startDatabase(database(env));
  run("npx", ["prisma", "migrate", "deploy"], { quiet: true });
  say(`Starting the website at http://localhost:${PORT} (press Ctrl+C to stop it)...`);
  const child = spawn(process.execPath, ["scripts/start-dev.mjs"], { stdio: "inherit" });
  process.on("SIGINT", () => {}); // Ctrl+C reaches the website directly; wait for it to exit
  process.on("SIGTERM", () => child.kill("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}

async function down() {
  await stopWebsite();
  const env = readEnv();
  if (env?.DATABASE_URL) stopDatabase(database(env));
  done("Everything is stopped.");
}

const commands = { setup, up, down };
const command = commands[process.argv[2]];
if (!command) fail("Use one of: npm run setup, npm run up, npm run down");
await command();
