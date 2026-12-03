// Built by `bun run build:hook` from apps/mcp/presenceHookMain.ts. Do not edit.

// apps/mcp/presenceHookMain.ts
import { mkdir as mkdir2, readFile as readFile2, rename as rename2, rm as rm2, writeFile as writeFile2 } from "node:fs/promises";
import { dirname as dirname3 } from "node:path";

// packages/client/src/clientConfig.ts
var TOKEN_PATTERN = /^cpk_[A-Za-z0-9_-]{43}$/;
var HOSTED_API_URL = "https://codepanel.ai";
var LEGACY_HOSTED_API_URL = "https://zealous-schnauzer-450.convex.site";
var LEGACY_HOSTED_HOST = new URL(LEGACY_HOSTED_API_URL).hostname;
var HOSTED_HOSTS = new Set([
  "codepanel.ai",
  "www.codepanel.ai",
  LEGACY_HOSTED_HOST,
  LEGACY_HOSTED_HOST.replace(/\.convex\.site$/, ".convex.cloud")
]);
var LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
var CONVEX_CLOUD_HOST = /\.convex\.cloud$/;
function apiUrlFor(raw) {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`"${raw}" is not a URL. Use https://codepanel.ai, or your own deployment's address.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`"${raw}" is not an http(s) URL.`);
  }
  if (parsed.protocol === "http:" && !LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`"${raw}" would send your token unencrypted. Use https://.`);
  }
  if (HOSTED_HOSTS.has(parsed.hostname))
    return HOSTED_API_URL;
  if (CONVEX_CLOUD_HOST.test(parsed.hostname)) {
    return trimmed.replace(parsed.host, parsed.host.replace(CONVEX_CLOUD_HOST, ".convex.site"));
  }
  return trimmed;
}
var CLIENT_HEADER = "X-CodePanel-Client";
var PLUGIN_VERSION_HEADER = "X-CodePanel-Plugin-Version";
var SURFACE_HEADER = "X-CodePanel-Surface";
var TRACEPARENT_PATTERN = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/i;
var RESERVED_TRACEPARENT = /^ff-|^[0-9a-f]{2}-0{32}-|-0{16}-[0-9a-f]{2}$/i;
function traceparentFromEnv(env) {
  const value = env.TRACEPARENT?.trim();
  if (!value || !TRACEPARENT_PATTERN.test(value) || RESERVED_TRACEPARENT.test(value))
    return;
  return value;
}
var NOT_SIGNED_IN = "Not signed in. Run `codepanel login`, or set CODEPANEL_TOKEN (an API token from Settings → API tokens); " + "set CODEPANEL_URL too only for a deployment other than codepanel.ai.";
function savedApiUrl(url) {
  try {
    return apiUrlFor(url);
  } catch {
    return url;
  }
}
function sameDeployment(a, b) {
  try {
    return apiUrlFor(a) === apiUrlFor(b);
  } catch {
    return false;
  }
}
function callerHeaders(caller) {
  const headers = {};
  if (caller?.client)
    headers[CLIENT_HEADER] = caller.client;
  if (caller?.pluginVersion)
    headers[PLUGIN_VERSION_HEADER] = caller.pluginVersion;
  if (caller?.surface)
    headers[SURFACE_HEADER] = caller.surface;
  return headers;
}
function configFromEnv(env = process.env, stored = null, now = Date.now()) {
  const envUrl = env.CODEPANEL_URL?.trim();
  const url = envUrl ? apiUrlFor(envUrl) : stored && savedApiUrl(stored.url);
  const envToken = env.CODEPANEL_TOKEN?.trim();
  const usable = stored && url && sameDeployment(stored.url, url) ? stored : null;
  if (!envToken && usable?.expiresAt !== undefined && usable.expiresAt <= now) {
    throw new Error("Your saved login has expired. Run `codepanel login` again.");
  }
  const token = envToken || usable?.token;
  if (!url || !token)
    throw new Error(NOT_SIGNED_IN);
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error("CODEPANEL_TOKEN must be an API token from Settings → API tokens (it starts with cpk_). " + "Webhook secrets are no longer accepted.");
  }
  return { url, token, traceparent: traceparentFromEnv(env) };
}

// packages/client/src/rateLimitRetry.ts
var RATE_LIMIT_ATTEMPTS = 4;
var RATE_LIMIT_MAX_WAIT_MS = 120000;
var FALLBACK_WAIT_MS = 1000;
var MS_PER_SECOND = 1000;
var JITTER_SHARE = 0.25;
function quietSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted)
      return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}
var TOO_MANY_REQUESTS = 429;
function retryAfterHeader(response) {
  const seconds = Number(response.headers.get("retry-after") ?? Number.NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}
function rateLimitedAfter(error) {
  const { status, details } = error ?? {};
  if (status !== TOO_MANY_REQUESTS)
    return;
  return details?.retryAfter ?? null;
}
function retryDelayMs(retryAfterSeconds, random) {
  const base = retryAfterSeconds !== undefined && retryAfterSeconds > 0 ? retryAfterSeconds * MS_PER_SECOND : FALLBACK_WAIT_MS;
  return Math.ceil(base * (1 + JITTER_SHARE * random()));
}
async function retryRateLimited(call, rateLimited, policy = {}, signal) {
  const attempts = policy.attempts ?? RATE_LIMIT_ATTEMPTS;
  const maxWaitMs = policy.maxWaitMs ?? RATE_LIMIT_MAX_WAIT_MS;
  const sleep = policy.sleep ?? quietSleep;
  const now = policy.now ?? Date.now;
  const random = policy.random ?? Math.random;
  const deadline = now() + maxWaitMs;
  for (let attempt = 1;; attempt++) {
    try {
      return await call();
    } catch (error) {
      const retryAfter = rateLimited(error);
      if (retryAfter === undefined || attempt >= attempts || signal?.aborted)
        throw error;
      const delay = retryDelayMs(retryAfter ?? undefined, random);
      if (now() + delay > deadline)
        throw error;
      await sleep(delay, signal);
      if (signal?.aborted)
        throw error;
    }
  }
}
// packages/client/src/client.ts
class CodePanelError extends Error {
  status;
  details;
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
    this.name = "CodePanelError";
  }
  get code() {
    return this.details.code;
  }
}
async function readBody(response) {
  const text = await response.text();
  if (text === "")
    return { parsed: true, body: null };
  try {
    return { parsed: true, body: JSON.parse(text) };
  } catch {
    return { parsed: false, body: null };
  }
}
function errorFrom(response, body) {
  const details = body ?? {};
  const { error, code, scope, reason, applied, fields, nextAction } = details;
  const retryAfter = details.retryAfter ?? retryAfterHeader(response);
  return new CodePanelError(response.status, error ?? `HTTP ${response.status}`, {
    ...code === undefined ? {} : { code },
    ...retryAfter === undefined ? {} : { retryAfter },
    ...scope === undefined ? {} : { scope },
    ...reason === undefined ? {} : { reason },
    ...applied === undefined ? {} : { applied },
    ...fields === undefined ? {} : { fields },
    ...nextAction === undefined ? {} : { nextAction }
  });
}
var MAX_BRIEF_PATHS = 200;
var MAX_BRIEF_PATHS_QUERY_CHARS = 16000;
function briefPathsParam(paths) {
  const kept = [];
  let size = 0;
  for (const path of paths) {
    const encoded = new URLSearchParams({ p: path }).toString().length - 2 + 3;
    const fits = size + encoded <= MAX_BRIEF_PATHS_QUERY_CHARS;
    if (path.includes(",") || !fits || kept.length >= MAX_BRIEF_PATHS)
      continue;
    kept.push(path);
    size += encoded;
  }
  return {
    param: kept.length > 0 ? kept.join(",") : undefined,
    skipped: paths.length - kept.length
  };
}

class CodePanelClient {
  config;
  signal;
  base;
  fetchImpl;
  constructor(config, signal) {
    this.config = config;
    this.signal = signal;
    this.base = `${config.url.replace(/\/+$/, "")}/api/v1`;
    this.fetchImpl = config.fetch ?? fetch;
  }
  withSignal(signal) {
    return new CodePanelClient(this.config, this.signal ? AbortSignal.any([this.signal, signal]) : signal);
  }
  request(method, path, input = {}, options = {}) {
    const policy = this.config.rateLimitRetry;
    const once = () => this.requestOnce(method, path, input);
    if (policy === false || method === "POST" && options.idempotent !== true)
      return once();
    return retryRateLimited(once, rateLimitedAfter, policy, this.signal);
  }
  async requestOnce(method, path, input) {
    const defined = Object.entries(input).filter(([, v]) => v !== undefined);
    let url = `${this.base}${path}`;
    const init = {
      method,
      headers: {
        Authorization: `Bearer ${this.config.token}`,
        ...callerHeaders(this.config.caller?.())
      }
    };
    if (this.signal)
      init.signal = this.signal;
    if (method === "GET") {
      if (defined.length)
        url += `?${new URLSearchParams(defined.map(([k, v]) => [k, String(v)]))}`;
    } else {
      init.headers = { ...init.headers, "Content-Type": "application/json" };
      init.body = JSON.stringify(Object.fromEntries(defined));
    }
    const response = await this.fetchImpl(url, init);
    const { parsed, body } = await readBody(response);
    if (!response.ok)
      throw errorFrom(response, body);
    if (!parsed) {
      throw new CodePanelError(response.status, `Unexpected non-JSON response from ${this.base}${path}. Is CODEPANEL_URL https://codepanel.ai or your own deployment's address?`);
    }
    return body;
  }
  me = () => this.request("GET", "/me");
  listRepos = () => this.request("GET", "/repos");
  listConnectableRepos = () => this.request("GET", "/github/repos");
  connectRepo = (repo) => this.request("POST", "/repos/connect", { repo });
  disconnectRepo = (repo) => this.request("POST", "/repos/disconnect", { repo });
  updateRepoSettings = (args) => this.request("POST", "/repos/settings", args);
  getRepoSwitches = (repo) => this.request("GET", "/repos/switches", {
    repo
  });
  getBudget = (repo) => this.request("GET", "/budget", { repo });
  setBudget = (args) => this.request("POST", "/budget", args);
  getAutoReload = () => this.request("GET", "/auto-reload");
  setAutoReload = (args) => this.request("POST", "/auto-reload", args);
  getCreditsFirst = () => this.request("GET", "/credits-first");
  setCreditsFirst = (enabled) => this.request("POST", "/credits-first", { enabled });
  reviewerTools = (args = {}) => this.request("GET", "/reviewer-tools", args);
  listPanels = (filter = {}) => this.request("GET", "/panels", filter);
  listModels = () => this.request("GET", "/models");
  listRoles = () => this.request("GET", "/roles");
  addReviewer = (args) => this.request("POST", "/panels/reviewers/add", args);
  removeReviewer = (args) => this.request("POST", "/panels/reviewers/remove", args);
  updateMember = (args) => this.request("POST", "/panels/members/update", args);
  setOrchestrator = (args) => this.request("POST", "/panels/orchestrator", args);
  updatePanel = (args) => this.request("POST", "/panels/update", args);
  keyStatus = () => this.request("GET", "/keys");
  triggerReview = (args) => this.request("POST", "/reviews/trigger", {
    ...args,
    traceparent: args.traceparent ?? this.config.traceparent
  });
  setRounds = (args) => this.request("POST", "/reviews/rounds", args);
  getReview = (repo, pr) => this.request("GET", "/review", { repo, pr });
  getReviewStatus = (repo, pr) => this.request("GET", "/reviews/status", { repo, pr });
  listSessions = (args) => this.request("GET", "/sessions", args);
  getSession = (id) => this.request("GET", "/sessions/get", { id });
  listFindings = (args) => this.request("GET", "/findings", args);
  dismissFinding = (args) => this.request("POST", "/findings/dismiss", { ...args });
  reopenFinding = (target) => this.request("POST", "/findings/reopen", { ...target });
  getKnowledge = (repo) => this.request("GET", "/knowledge", { repo });
  replaceKnowledge = (repo, markdown) => this.request("POST", "/knowledge", { repo, markdown });
  rate = (args) => this.request("POST", "/feedback", { ...args });
  rateMany = (args) => this.request("POST", "/feedback", { ...args });
  ask = (args) => this.request("POST", "/reviews/ask", { ...args });
  getQuestion = (id) => this.request("GET", "/reviews/ask", { id });
  listLearnings = (repo) => this.request("GET", "/learnings", { repo });
  addLearning = (args) => this.request("POST", "/learnings", { ...args });
  rateLearning = (args) => this.request("POST", "/learnings/feedback", { ...args });
  getReviewBrief = (repo, paths) => this.request("GET", "/review-brief", {
    repo,
    paths: briefPathsParam(paths ?? []).param
  });
  getQuality = (repo, days) => this.request("GET", "/quality", { repo, days });
  listEscapes = (repo, days) => this.request("GET", "/escapes", { repo, days });
  markEscape = (args) => this.request("POST", "/escapes/mark", { ...args });
  submitHandoff = (args) => this.request("POST", "/reviews/handoff", { ...args });
  submitLocalReview = (args) => this.request("POST", "/reviews/local", { ...args });
  sendAgentFeedback = (args) => this.request("POST", "/agent-feedback", { ...args });
}

// packages/client/src/credentials.ts
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
function configDir(env = process.env) {
  if (env.CODEPANEL_CONFIG_DIR)
    return env.CODEPANEL_CONFIG_DIR;
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "codepanel");
}
function credentialsPath(env = process.env) {
  return join(configDir(env), "credentials.json");
}
function isStored(value) {
  if (typeof value !== "object" || value === null)
    return false;
  const v = value;
  return typeof v.url === "string" && typeof v.token === "string";
}
async function loadCredentials(env = process.env) {
  try {
    const parsed = JSON.parse(await readFile(credentialsPath(env), "utf8"));
    return isStored(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// apps/mcp/presenceGit.ts
import { execFile } from "node:child_process";
import { basename } from "node:path";
var GIT_TIMEOUT_MS = 5000;
var GIT_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
var GIT_OPTIONS = ["-c", "core.quotePath=false"];
var DEFAULT_BASE_REF = "origin/main";
var MAX_REPORTED_FILES = 200;
var MAX_PATH_CHARS = 300;
function gitRunner(cwd, timeoutMs = GIT_TIMEOUT_MS) {
  return (args) => new Promise((resolve, reject) => {
    execFile("git", [...GIT_OPTIONS, ...args], { cwd, timeout: timeoutMs, maxBuffer: GIT_MAX_BUFFER_BYTES }, (error, stdout) => error ? reject(error) : resolve(stdout));
  });
}
function repoFromRemote(url) {
  const match = url.trim().match(/(?:^|[@/])github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return match ? `${match[1]}/${match[2]}` : undefined;
}
var lines = (text) => text.split(`
`).map((line) => line.trim()).filter(Boolean);
async function soft(run, args) {
  try {
    return (await run(args)).trim();
  } catch {
    return;
  }
}
async function baseRefOf(run) {
  const head = await soft(run, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  return head || DEFAULT_BASE_REF;
}
async function collectGitState(run) {
  const [toplevel, remote, branch, headSha, baseRef] = await Promise.all([
    soft(run, ["rev-parse", "--show-toplevel"]),
    soft(run, ["remote", "get-url", "origin"]),
    soft(run, ["rev-parse", "--abbrev-ref", "HEAD"]),
    soft(run, ["rev-parse", "HEAD"]),
    baseRefOf(run)
  ]);
  const repo = remote ? repoFromRemote(remote) : undefined;
  if (!toplevel || !repo)
    return;
  const mergeBase = await soft(run, ["merge-base", "HEAD", baseRef]);
  const since = mergeBase ?? "HEAD";
  const [changed, untracked, baseChanged] = await Promise.all([
    soft(run, ["diff", "--name-only", since]),
    soft(run, ["ls-files", "--others", "--exclude-standard", "--full-name", "--", ":/"]),
    mergeBase ? soft(run, ["diff", "--name-only", mergeBase, baseRef]) : undefined
  ]);
  const every = [...new Set([...lines(changed ?? ""), ...lines(untracked ?? "")])];
  const all = every.filter((file) => file.length <= MAX_PATH_CHARS).sort();
  return {
    repo,
    branch: branch && branch !== "HEAD" ? branch : undefined,
    headSha: headSha || undefined,
    worktree: basename(toplevel),
    baseRef,
    files: all.slice(0, MAX_REPORTED_FILES),
    filesTruncated: all.length > MAX_REPORTED_FILES || all.length < every.length,
    baseChanged: lines(baseChanged ?? "")
  };
}

// apps/mcp/presenceHook.ts
import { dirname as dirname2, isAbsolute, join as join2 } from "node:path";

// packages/client/src/presenceClient.ts
var sendHeartbeat = (c, args) => c.request("POST", "/presence", { ...args });

// apps/mcp/presencePeers.ts
var PRESENCE_ENV = "CODEPANEL_PRESENCE";
var KEEPALIVE_MS = 4 * 60000;
var RECHECK_REPO_MS = 10 * 60000;
var BASE_FILES_SHOWN = 20;
var TOO_MANY_REQUESTS2 = 429;
function isFinalRefusal(error) {
  return error instanceof CodePanelError && error.status >= 400 && error.status < 500 && error.status !== TOO_MANY_REQUESTS2;
}
function presenceEnabled(env) {
  return !["off", "0", "false"].includes((env[PRESENCE_ENV] ?? "").trim().toLowerCase());
}
async function connectedRepo(client, remote) {
  const wanted = remote.toLowerCase();
  const repos = await client.listRepos();
  return repos.find((r) => r.isActive && r.githubFullName.toLowerCase() === wanted)?.githubFullName;
}
function peersBlock(view, state) {
  if (state.repo.toLowerCase() !== view.repo.toLowerCase())
    return;
  const mine = new Set(state.files);
  const drift = state.baseChanged.filter((file) => mine.has(file));
  if (view.overlaps.length === 0 && drift.length === 0)
    return;
  return {
    repo: view.repo,
    nextAction: view.nextAction,
    note: view.note,
    peerCount: view.peers.length,
    overlaps: view.overlaps,
    ...drift.length > 0 ? {
      baseDrift: {
        ref: state.baseRef,
        fileCount: drift.length,
        files: drift.slice(0, BASE_FILES_SHOWN),
        note: `${state.baseRef} changed files you also change since your branch left it (as of your last fetch): expect a merge conflict there.`
      }
    } : {}
  };
}

// apps/mcp/presenceHook.ts
var MIN_INTERVAL_MS = 15000;
var REFUSED_PAUSE_MS = 60 * 60000;
var FORGET_SESSION_MS = 24 * 60 * 60000;
var STATE_FILE = "codepanel-presence.json";
var AGENT = "claude-code";
var MAX_SESSION_KEY_CHARS = 80;
var FILES_PER_OVERLAP = 10;
var STOP_EVENT = "Stop";
var text = (value) => typeof value === "string" && value ? value : undefined;
function checkoutDir(input) {
  const file = text(input.tool_input?.file_path) ?? text(input.tool_input?.notebook_path);
  if (file && isAbsolute(file))
    return dirname2(file);
  return text(input.cwd);
}
var fingerprint = (s) => JSON.stringify([s.repo, s.branch, s.headSha, s.files]);
function resting(session, now, turnEnded) {
  if (!session)
    return false;
  if (session.refusedAt !== undefined && now - session.refusedAt < REFUSED_PAUSE_MS)
    return true;
  return !turnEnded && now - session.sentAt < MIN_INTERVAL_MS;
}
function due(session, print, now) {
  return !session || session.fingerprint !== print || now - session.sentAt >= KEEPALIVE_MS;
}
async function resolveRepo(hook, remote, client, now) {
  if (hook.repo?.remote === remote)
    return hook.repo.name;
  if (hook.repoMissing?.remote === remote && now - hook.repoMissing.at < RECHECK_REPO_MS) {
    return;
  }
  const name = await connectedRepo(client, remote);
  hook.repo = name ? { remote, name } : undefined;
  hook.repoMissing = name ? undefined : { remote, at: now };
  return name;
}
function forgetOld(hook, now) {
  for (const [key, session] of Object.entries(hook.sessions)) {
    if (now - session.sentAt > FORGET_SESSION_MS)
      delete hook.sessions[key];
  }
}
var MAX_PATH_CHARS2 = 120;
var PATH_UNSAFE = /[^\p{L}\p{N}._/@+ -]/gu;
var pathLabel = (value) => `\`${value.slice(0, MAX_PATH_CHARS2).replace(PATH_UNSAFE, "_")}\``;
var filesText = (files, count) => `${files.slice(0, FILES_PER_OVERLAP).map(pathLabel).join(", ")}${count > FILES_PER_OVERLAP ? ` (+${count - FILES_PER_OVERLAP} more)` : ""}`;
function formatPeersContext(block) {
  const lines = [`CodePanel presence in ${block.repo}:`];
  for (const o of block.overlaps) {
    lines.push(`- Another live agent (list_peers id ${pathLabel(o.with)}) changes files you change: ${filesText(o.files, o.fileCount)}`);
  }
  if (block.baseDrift) {
    const d = block.baseDrift;
    lines.push(`- ${d.ref} changed files you change since your branch left it: ${filesText(d.files, d.fileCount)}`);
  }
  if (block.overlaps.length > 0) {
    lines.push("Before you change those files further, call list_peers for that agent's branch and read it or its pull request, or split the work.");
  }
  return lines.join(`
`);
}
var toldKey = (block) => JSON.stringify([block.overlaps.map((o) => [o.with, o.files]), block.baseDrift?.files ?? []]);
async function runPresenceHook(input, deps) {
  try {
    return await heartbeatOnce(input, deps);
  } catch {
    return;
  }
}
async function gitDir(run) {
  try {
    return (await run(["rev-parse", "--absolute-git-dir"])).trim() || undefined;
  } catch {
    return;
  }
}
async function heartbeatOnce(input, deps) {
  const sessionKey = text(input.session_id)?.slice(0, MAX_SESSION_KEY_CHARS);
  const dir = checkoutDir(input);
  if (!presenceEnabled(deps.env) || !sessionKey || !dir)
    return;
  const run = deps.runner(dir);
  const git = await gitDir(run);
  if (!git)
    return;
  const statePath = join2(git, STATE_FILE);
  const now = deps.now();
  const hook = await deps.readState(statePath) ?? { sessions: {} };
  const session = hook.sessions[sessionKey];
  const turnEnded = input.hook_event_name === STOP_EVENT;
  if (turnEnded && !session)
    return;
  if (resting(session, now, turnEnded))
    return;
  const client = await deps.client();
  if (!client)
    return;
  const state = await collectGitState(run);
  if (!state)
    return;
  const print = fingerprint(state);
  if (!due(session, print, now))
    return;
  let note;
  try {
    const repo = await resolveRepo(hook, state.repo, client, now);
    if (!repo)
      return;
    const view = await sendHeartbeat(client, {
      repo,
      sessionKey,
      agent: AGENT,
      branch: state.branch,
      headSha: state.headSha,
      worktree: state.worktree,
      files: state.files,
      filesTruncated: state.filesTruncated || undefined
    });
    const block = peersBlock(view, state);
    const told = turnEnded ? session?.told : block ? toldKey(block) : undefined;
    if (block && !turnEnded && told !== session?.told)
      note = formatPeersContext(block);
    hook.sessions[sessionKey] = { fingerprint: print, sentAt: now, told };
  } catch (error) {
    hook.sessions[sessionKey] = {
      fingerprint: "",
      sentAt: now,
      told: session?.told,
      ...isFinalRefusal(error) ? { refusedAt: now } : {}
    };
  } finally {
    forgetOld(hook, now);
    await deps.writeState(statePath, hook).catch(() => {
      return;
    });
  }
  return note;
}

// apps/mcp/presenceHookMain.ts
var REQUEST_TIMEOUT_MS = 4000;
var GIT_TIMEOUT_MS2 = 2000;
var HOOK_CLIENT = "codepanel-plugin-hook";
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin)
    chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}
async function signedInClient() {
  try {
    const config = configFromEnv(process.env, await loadCredentials(process.env));
    return new CodePanelClient({ ...config, caller: () => ({ client: HOOK_CLIENT }) }, AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  } catch {
    return;
  }
}
async function readState(path) {
  try {
    const parsed = JSON.parse(await readFile2(path, "utf8"));
    return typeof parsed.sessions === "object" && parsed.sessions !== null ? parsed : undefined;
  } catch {
    return;
  }
}
async function writeState(path, state) {
  await mkdir2(dirname3(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  try {
    await writeFile2(temp, JSON.stringify(state));
    await rename2(temp, path);
  } catch (error) {
    await rm2(temp, { force: true });
    throw error;
  }
}
async function main() {
  let input;
  try {
    input = JSON.parse(await readStdin());
  } catch {
    return;
  }
  const note = await runPresenceHook(input, {
    env: process.env,
    now: Date.now,
    runner: (dir) => gitRunner(dir, GIT_TIMEOUT_MS2),
    client: signedInClient,
    readState,
    writeState
  });
  if (!note)
    return;
  const output = JSON.stringify({
    hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: note }
  });
  await new Promise((resolve) => process.stdout.write(output, () => resolve()));
}
main().then(() => process.exit(0), () => process.exit(0));
