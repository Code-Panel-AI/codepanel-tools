// Built by `bun run build:hook` from apps/mcp/steerHookMain.ts. Do not edit.

// apps/mcp/steerHookMain.ts
import { execFile as execFile2 } from "node:child_process";
import { mkdir as mkdir2, readFile as readFile2, rename as rename2, rm as rm2, writeFile as writeFile2 } from "node:fs/promises";
import { dirname as dirname2 } from "node:path";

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
var GIT_TIMEOUT_MS = 5000;
var GIT_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
var GIT_OPTIONS = ["-c", "core.quotePath=false"];
function gitRunner(cwd, timeoutMs = GIT_TIMEOUT_MS) {
  return (args) => new Promise((resolve, reject) => {
    execFile("git", [...GIT_OPTIONS, ...args], { cwd, timeout: timeoutMs, maxBuffer: GIT_MAX_BUFFER_BYTES }, (error, stdout) => error ? reject(error) : resolve(stdout));
  });
}
function repoFromRemote(url) {
  const match = url.trim().match(/(?:^|[@/])github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

// apps/mcp/steerHook.ts
import { homedir as homedir2 } from "node:os";
import { join as join2, resolve } from "node:path";

// apps/mcp/presencePeers.ts
var KEEPALIVE_MS = 4 * 60000;
var RECHECK_REPO_MS = 10 * 60000;
async function connectedRepo(client, remote) {
  const wanted = remote.toLowerCase();
  const repos = await client.listRepos();
  return repos.find((r) => r.isActive && r.githubFullName.toLowerCase() === wanted)?.githubFullName;
}

// apps/mcp/steerHook.ts
var STEER_ENV = "CODEPANEL_STEER";
var FORCE_PUSH_ENV = "CODEPANEL_FORCE_PUSH";
var RAW_GH_ENV = "CODEPANEL_RAW_GH";
var STATE_FILE = "codepanel-steer.json";
var PR_CACHE_TTL_MS = 10 * 60000;
var SHORT_SHA = 7;
var OFF_VALUES = new Set(["off", "0", "false"]);
var ON_VALUES = new Set(["1", "true", "yes"]);
var SHELL_WRAPPERS = new Set(["env", "command", "exec", "nohup", "time"]);
var GIT_FLAGS_WITH_ARG = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env"
]);
var ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
var CODEPANEL_COMMENT_LINE = /^\s*\/(?:feedback|review)(?=$|\s)/m;
var str = (v) => typeof v === "string" && v ? v : undefined;
function splitSegments(command) {
  const segments = [];
  let cur = "";
  let quote = null;
  for (let i = 0;i < command.length; i++) {
    const ch = command[i] ?? "";
    if (quote) {
      cur += ch;
      if (ch === "\\" && quote === '"' && i + 1 < command.length)
        cur += command[++i] ?? "";
      else if (ch === quote)
        quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
    } else if (ch === "\\" && i + 1 < command.length) {
      cur += ch + (command[++i] ?? "");
    } else if (ch === ";" || ch === `
` || ch === "|") {
      if (cur.trim())
        segments.push(cur.trim());
      cur = "";
      if (ch === "|" && command[i + 1] === "|")
        i++;
    } else if (ch === "&" && command[i + 1] === "&") {
      if (cur.trim())
        segments.push(cur.trim());
      cur = "";
      i++;
    } else {
      cur += ch;
    }
  }
  if (cur.trim())
    segments.push(cur.trim());
  return segments;
}
function tokenize(segment) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let inToken = false;
  for (let i = 0;i < segment.length; i++) {
    const ch = segment[i] ?? "";
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < segment.length)
        cur += segment[++i] ?? "";
      else if (ch === quote)
        quote = null;
      else
        cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
    } else if (ch === "\\" && i + 1 < segment.length) {
      cur += segment[++i] ?? "";
      inToken = true;
    } else if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(cur);
        cur = "";
        inToken = false;
      }
    } else {
      cur += ch;
      inToken = true;
    }
  }
  if (inToken)
    tokens.push(cur);
  return tokens;
}
function peelPrefixes(tokens) {
  const prefixes = {};
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i] ?? "";
    if (SHELL_WRAPPERS.has(tok)) {
      i++;
      continue;
    }
    const m = tok.match(ENV_ASSIGNMENT);
    if (!m?.[1])
      break;
    prefixes[m[1]] = m[2] ?? "";
    i++;
  }
  return { prefixes, rest: tokens.slice(i) };
}
function resolveShellPath(base, target) {
  const expanded = target === "~" ? homedir2() : target.startsWith("~/") ? join2(homedir2(), target.slice(2)) : target;
  return resolve(base, expanded);
}
function gitSubcommand(args) {
  let i = 0;
  const chdirs = [];
  while (i < args.length) {
    const tok = args[i] ?? "";
    if (tok === "--")
      return;
    if (!tok.startsWith("-"))
      return { sub: tok, rest: args.slice(i + 1), chdirs };
    if (tok === "-C" && args[i + 1]) {
      chdirs.push(args[i + 1]);
      i += 2;
    } else if (GIT_FLAGS_WITH_ARG.has(tok)) {
      i += 2;
    } else {
      i += 1;
    }
  }
  return;
}
function cdTarget(args) {
  for (const tok of args) {
    if (tok === "--" || tok === "-L" || tok === "-P")
      continue;
    if (tok.startsWith("-"))
      return;
    return tok;
  }
  return;
}
function ghCommentBody(args) {
  for (let i = 0;i < args.length; i++) {
    const tok = args[i] ?? "";
    if ((tok === "--body" || tok === "-b") && args[i + 1] !== undefined)
      return args[i + 1];
    if (tok.startsWith("--body="))
      return tok.slice("--body=".length);
    if (tok.startsWith("-b="))
      return tok.slice("-b=".length);
  }
  return;
}
function flagSet(env, prefixes, name, values) {
  const fromEnv = (env[name] ?? "").trim().toLowerCase();
  if (values.has(fromEnv))
    return true;
  const fromPrefix = (prefixes[name] ?? "").trim().toLowerCase();
  return values.has(fromPrefix);
}
function classifyBashCommand(command) {
  const cdDirs = [];
  for (const segment of splitSegments(command)) {
    const { prefixes, rest } = peelPrefixes(tokenize(segment));
    const bin = rest[0];
    if (bin === "cd") {
      const target = cdTarget(rest.slice(1));
      if (target)
        cdDirs.push(target);
      continue;
    }
    if (bin === "git") {
      const parsed = gitSubcommand(rest.slice(1));
      if (parsed?.sub === "push") {
        if (parsed.rest.some((a) => a === "--dry-run" || a === "-n"))
          continue;
        const chdirs = [...cdDirs, ...parsed.chdirs];
        return { kind: "git_push", prefixes, ...chdirs.length > 0 ? { chdirs } : {} };
      }
    } else if (bin === "gh" && rest[1] === "pr") {
      const chdirs = cdDirs.length > 0 ? { chdirs: [...cdDirs] } : {};
      if (rest[2] === "create")
        return { kind: "gh_pr_create", prefixes, ...chdirs };
      if (rest[2] === "comment") {
        const body = ghCommentBody(rest.slice(3));
        const candidate = body ?? (segment.includes("<<") ? command : undefined);
        if (candidate && CODEPANEL_COMMENT_LINE.test(candidate)) {
          return { kind: "gh_pr_comment_command", prefixes, ...chdirs };
        }
      }
    }
  }
  return null;
}
function prFromResponse(response) {
  const text = typeof response === "string" ? response : typeof response === "object" && response !== null ? [
    str(response.stdout),
    str(response.stderr)
  ].filter(Boolean).join(`
`) : "";
  const match = text.match(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/);
  if (!match?.[1] || !match[2])
    return;
  return { repo: match[1], pr: Number.parseInt(match[2], 10) };
}
function responseFailed(response) {
  if (typeof response !== "object" || response === null)
    return false;
  const r = response;
  return r.interrupted === true || r.is_error === true || typeof r.exitCode === "number" && r.exitCode !== 0;
}
async function softGit(run, args) {
  try {
    return (await run(args)).trim() || undefined;
  } catch {
    return;
  }
}
async function resolveRepo(state, remote, client, now) {
  if (state.repo?.remote === remote)
    return state.repo.name;
  if (state.repoMissing?.remote === remote && now - state.repoMissing.at < RECHECK_REPO_MS) {
    return;
  }
  const name = await connectedRepo(client, remote);
  state.repo = name ? { remote, name } : undefined;
  state.repoMissing = name ? undefined : { remote, at: now };
  return name;
}
async function resolvePrNumber(state, repo, branch, dir, deps, now) {
  const key = `${repo}:${branch}`;
  const cached = state.prs[key];
  if (cached && now - cached.checkedAt < PR_CACHE_TTL_MS)
    return cached.pr;
  const pr = await deps.ghPrNumber(dir);
  if (pr !== undefined)
    state.prs[key] = { pr, checkedAt: now };
  return pr;
}
function evaluatePushGuard(pr, status, review) {
  if (!status.found || status.prState === "merged" || status.prState === "closed")
    return;
  if (!status.finished) {
    return {
      kind: "deny",
      reason: `A CodePanel review is running on PR #${pr}; pushing cancels it and wastes spend. Call wait_for_review first, or re-run with ${FORCE_PUSH_ENV}=1.`
    };
  }
  const next = review?.payload?.nextAction;
  if ((status.disputes?.pending ?? 0) > 0 && (!next || next.action === "wait")) {
    return {
      kind: "deny",
      reason: `PR #${pr} has ${status.disputes.pending} pending CodePanel dispute(s) settling shortly. Call wait_for_review first, or re-run with ${FORCE_PUSH_ENV}=1.`
    };
  }
  if (next?.action === "done" && review?.payload?.nextRound === "will-run-on-push") {
    return {
      kind: "deny",
      reason: `PR #${pr} is already green on CodePanel; pushing triggers a full new review round. Stop here unless behavior changed, or re-run with ${FORCE_PUSH_ENV}=1.`
    };
  }
  if (next?.action === "rate" && review && review.open.critical === 0 && review.open.warning === 0 && review.payload?.nextRound === "will-run-on-push") {
    return {
      kind: "deny",
      reason: `PR #${pr} has only suggestions open (nothing blocks); pushing starts another review round. Rate them with rate_finding instead, or re-run with ${FORCE_PUSH_ENV}=1.`
    };
  }
  return;
}
async function handlePreComment(dir, deps) {
  const run = deps.git(dir);
  const [gitDir, remoteUrl] = await Promise.all([
    softGit(run, ["rev-parse", "--absolute-git-dir"]),
    softGit(run, ["remote", "get-url", "origin"])
  ]);
  const remote = remoteUrl ? repoFromRemote(remoteUrl) : undefined;
  if (!gitDir || !remote)
    return;
  const client = await deps.client();
  if (!client)
    return;
  const statePath = join2(gitDir, STATE_FILE);
  const now = deps.now();
  const state = await deps.readState(statePath) ?? { prs: {} };
  try {
    const repo = await resolveRepo(state, remote, client, now);
    if (!repo)
      return;
    return {
      kind: "deny",
      reason: `Use CodePanel's rate_finding or trigger_review tool (or codepanel feedback) instead of gh pr comment so you get immediate gate status. Re-run with ${RAW_GH_ENV}=1 to comment directly.`
    };
  } finally {
    await deps.writeState(statePath, state).catch(() => {
      return;
    });
  }
}
async function handlePrePush(dir, deps) {
  const run = deps.git(dir);
  const [gitDir, remoteUrl, branch] = await Promise.all([
    softGit(run, ["rev-parse", "--absolute-git-dir"]),
    softGit(run, ["remote", "get-url", "origin"]),
    softGit(run, ["rev-parse", "--abbrev-ref", "HEAD"])
  ]);
  const remote = remoteUrl ? repoFromRemote(remoteUrl) : undefined;
  if (!gitDir || !remote || !branch || branch === "HEAD")
    return;
  const client = await deps.client();
  if (!client)
    return;
  const statePath = join2(gitDir, STATE_FILE);
  const now = deps.now();
  const state = await deps.readState(statePath) ?? { prs: {} };
  try {
    const repo = await resolveRepo(state, remote, client, now);
    if (!repo)
      return;
    const pr = await resolvePrNumber(state, repo, branch, dir, deps, now);
    if (!pr)
      return;
    const status = await client.getReviewStatus(repo, pr);
    if (!status.found)
      return;
    const review = status.finished && status.prState === "open" ? await client.getReview(repo, pr).catch(() => null) : null;
    return evaluatePushGuard(pr, status, review);
  } finally {
    await deps.writeState(statePath, state).catch(() => {
      return;
    });
  }
}
async function handlePostPushOrCreate(kind, input, dir, deps) {
  if (responseFailed(input.tool_response))
    return;
  const run = deps.git(dir);
  const [gitDir, remoteUrl, branch, headSha] = await Promise.all([
    softGit(run, ["rev-parse", "--absolute-git-dir"]),
    softGit(run, ["remote", "get-url", "origin"]),
    softGit(run, ["rev-parse", "--abbrev-ref", "HEAD"]),
    softGit(run, ["rev-parse", "HEAD"])
  ]);
  const created = kind === "gh_pr_create" ? prFromResponse(input.tool_response) : undefined;
  const remote = created?.repo ?? (remoteUrl ? repoFromRemote(remoteUrl) : undefined);
  if (!gitDir || !remote || !branch || !headSha)
    return;
  const client = await deps.client();
  if (!client)
    return;
  const statePath = join2(gitDir, STATE_FILE);
  const now = deps.now();
  const state = await deps.readState(statePath) ?? { prs: {} };
  try {
    const repo = await resolveRepo(state, remote, client, now);
    if (!repo)
      return;
    const pr = created?.pr ?? await resolvePrNumber(state, repo, branch, dir, deps, now);
    if (!pr)
      return;
    if (created)
      state.prs[`${repo}:${branch}`] = { pr: created.pr, checkedAt: now };
    const short = headSha.slice(0, SHORT_SHA);
    const verb = kind === "gh_pr_create" ? `Opened PR #${pr}` : `Pushed ${short} to PR #${pr}`;
    return {
      kind: "context",
      text: `${verb} (${repo}). Call wait_for_review(repo: "${repo}", pr: ${pr}, headSha: "${short}") to wait for the verdict instead of polling gh.`
    };
  } finally {
    await deps.writeState(statePath, state).catch(() => {
      return;
    });
  }
}
async function runSteerHook(input, deps) {
  try {
    const event = str(input.hook_event_name);
    const command = str(input.tool_input?.command);
    if (!event || !command)
      return;
    const matched = classifyBashCommand(command);
    if (!matched)
      return;
    if (flagSet(deps.env, matched.prefixes, STEER_ENV, OFF_VALUES))
      return;
    const dir = str(input.cwd);
    if (!dir)
      return;
    const targetDir = (matched.chdirs ?? []).reduce(resolveShellPath, dir);
    if (event === "PreToolUse") {
      if (matched.kind === "gh_pr_comment_command") {
        if (flagSet(deps.env, matched.prefixes, RAW_GH_ENV, ON_VALUES))
          return;
        return await handlePreComment(targetDir, deps);
      }
      if (matched.kind === "git_push") {
        if (flagSet(deps.env, matched.prefixes, FORCE_PUSH_ENV, ON_VALUES))
          return;
        return await handlePrePush(targetDir, deps);
      }
      return;
    }
    if (event === "PostToolUse" && (matched.kind === "git_push" || matched.kind === "gh_pr_create")) {
      return await handlePostPushOrCreate(matched.kind, input, targetDir, deps);
    }
    return;
  } catch {
    return;
  }
}

// apps/mcp/steerHookMain.ts
var REQUEST_TIMEOUT_MS = 3000;
var GIT_TIMEOUT_MS2 = 2000;
var GH_TIMEOUT_MS = 2500;
var HOOK_CLIENT = "codepanel-steer-hook";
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
function ghPrNumber(dir) {
  return new Promise((resolve) => {
    execFile2("gh", ["pr", "view", "--json", "number,state"], { cwd: dir, timeout: GH_TIMEOUT_MS }, (error, stdout) => {
      if (error)
        return resolve(undefined);
      try {
        const parsed = JSON.parse(stdout);
        if (parsed.state === "OPEN" && typeof parsed.number === "number") {
          return resolve(parsed.number);
        }
        resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  });
}
async function readState(path) {
  try {
    const parsed = JSON.parse(await readFile2(path, "utf8"));
    return typeof parsed.prs === "object" && parsed.prs !== null ? parsed : undefined;
  } catch {
    return;
  }
}
async function writeState(path, state) {
  await mkdir2(dirname2(path), { recursive: true });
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
  const decision = await runSteerHook(input, {
    env: process.env,
    now: Date.now,
    git: (dir) => gitRunner(dir, GIT_TIMEOUT_MS2),
    ghPrNumber,
    client: signedInClient,
    readState,
    writeState
  });
  if (!decision)
    return;
  const output = decision.kind === "deny" ? JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: decision.reason
    }
  }) : JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: decision.text
    }
  });
  await new Promise((resolve) => process.stdout.write(output, () => resolve()));
}
main().then(() => process.exit(0), () => process.exit(0));
