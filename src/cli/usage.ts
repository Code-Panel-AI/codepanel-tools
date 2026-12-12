/** The text `codepanel help` prints, kept apart from the parser. */
export const USAGE = `codepanel — operate CodePanel from the terminal

Sign in with "codepanel login" (codepanel.ai; --url for another deployment), or set
CODEPANEL_TOKEN (cpk_… from Settings → API tokens), plus CODEPANEL_URL for a deployment
other than codepanel.ai; the environment takes precedence.

  codepanel login [--url <site url>] [--scopes read,reviews:write] [--name <label>]
  codepanel logout

  codepanel whoami
  codepanel repos [--connectable]
  codepanel repos connect <owner/name>
  codepanel repos disconnect <owner/name>
  codepanel repos set <owner/name> [--auto-review on|off] [--max-auto-rounds <n>|none] [--bot-max-rounds <n>|default] [--panel <id>|none]
                      [--step-back-after-rounds <n>|default] [--trusted-bots <login[bot],...>|none]
                      [--gate off|critical|warning_high|warning|all] [--inline-suggestions on|off] [--agent-files on|off]
                      [--auto-approve off]
                      [--switches NAME=on|off|default,...]
                      [--escalate-to <login,...>|none [--escalate-on upheld_critical,round_limit,step_back,novel]]
                      [--cross-family on|off|none [--full-lane-paths <glob,...>] [--full-lane-marker <text>]]
  codepanel repos switches <owner/name>
  codepanel spend <owner/name> [--json]
  codepanel optimize <owner/name> [--json]
  codepanel budget [owner/name]
  codepanel budget set [--monthly <usd>|default|none] [--repo <owner/name> --cap <usd>|none]
  codepanel auto-reload
  codepanel auto-reload on|off|set [--threshold <usd>] [--pack <usd>] [--cap <usd>]
  codepanel credits-first [on|off|default]
  codepanel panel [--repo <owner/name>]
  codepanel panel --panel <id>
  codepanel panel tools [--repo <owner/name>]
  codepanel models [--low-cost]
  codepanel panel roles
  codepanel panel recommend [--cost low|medium|high] [--quality low|medium|high] [--repo <owner/name>] [--panel <id>] [--roles <id,id>] [--provider p] [--max-usd-per-pr <usd>]
  codepanel panel apply [--cost low|medium|high] [--quality low|medium|high] [--repo <owner/name>] [--panel <id>] [--roles <id,id>] [--provider p] [--max-usd-per-pr <usd>]
  codepanel panel restore --file <path|->
  codepanel panel add-reviewer [--panel <id>] --role <id> [--provider p [--model m]] [--effort e] [--name n] [--prompt text]
  codepanel panel add-reviewer [--panel <id>] --provider <p> --model <m> [--effort e] [--name n] [--prompt text]
  codepanel panel remove-reviewer [--panel <id>] --reviewer <id>
  codepanel panel update-member --reviewer <id> [--provider p --model m] [--effort e] [--name n] [--prompt text] [--instructions text] [--path-scope <json>]
  codepanel panel orchestrator [--panel <id>] --provider <p> --model <m> [--effort e]
  codepanel panel set [--panel <id>] [--name n] [--budget <usd>|none]
  codepanel keys
  codepanel review <owner/name#123> [--trigger [--traceparent <tp>]] [--panel <id>] [--wait [--timeout <secs>] [--sha <commit>]]
  codepanel review --local [owner/name] [--paths a,b]
  codepanel review --local --submit <file|-> [owner/name#123] [--sha <head-sha>] [--agent name]
  codepanel sessions [--repo owner/name] [--status active|completed|all] [--limit n]
  codepanel session <id>
  codepanel findings <owner/name#123> [--all]
  codepanel findings dismiss <findingId> [--reason false_positive|wrong_location|not_worth_fixing|duplicate|deferred|other]
                                         [--note text] [--agent name]
  codepanel findings reopen <owner/name#123> <F3> | <findingId>
  codepanel feedback <owner/name#123> <F3|review> up|down [reason] [--note text] [--agent name]
  codepanel knowledge <owner/name>
  codepanel knowledge set <owner/name> <file|->
  codepanel plans [owner/name] [--status active|completed|abandoned] [--all]
  codepanel plan <planId>
  codepanel plan create <file|->
  codepanel plan step <planId> <S3> pending|in_progress|done|blocked|skipped [--reason r] [--evidence e] [--agent name]
  codepanel learnings <owner/name>
  codepanel learn <owner/name> <text...> [--scope <path>] [--pr n] [--agent name]
  codepanel learning <owner/name> L3 up|down [--reason r] [--note text] [--pr n] [--agent name]
  codepanel quality <owner/name> [--days n]
  codepanel precision-audit <owner/name> [--week 2026-W43]
  codepanel escapes <owner/name> [--days n]
  codepanel escapes mark|unmark <owner/name> E3 [--note text] [--agent name]
  codepanel decide <owner/name> <question...> [--depth auto|fast|panel] [--reversibility easy|moderate|hard] [--file file] [--option text]
  codepanel decisions [owner/name] [--status decided]
  codepanel decision get <id>
  codepanel decision override <id> <text...> [--reason text] [--learn]
  codepanel presence [--intent text] [--agent name] [--session-key key]
  codepanel task start <owner/name> [--coding-agent <id>] [--team <id>] [--ticket <key>] --title <title> <prompt...>
  codepanel task delegate <owner/name> --title <title> [--tier economy|balanced|frontier] [--base-branch <b>] [--context text] [--files a,b] [--constraints text] [--done-when text] [--session <key>] [--no-escalate] [--no-land] [--idempotency-key <uuid>] [--acceptance-command <command>] <prompt...>
  codepanel task delegate <owner/name> --title <title> --model <provider/id> <prompt...>
  codepanel task handoffs [--session <key>] [--repo <owner/name>] [--limit <n>]
  codepanel task get <taskId>
  codepanel task stop <taskId>
  codepanel task retry <taskId> [--host local|cloud] [--tier economy|balanced|frontier]
  codepanel task bulk stop|retry <taskId...>
  codepanel tasks [--status queued|running|needs_you|succeeded|failed|stopped] [--repo owner/name]
  codepanel run get|diff <runId> [--detail]
  codepanel run wait <runId> [--until attention|end] [--after <n>] [--timeout <secs>]
  codepanel run answer <runId> <interruptId> allow|deny [--agent name]
  codepanel run stop|pause|resume <runId>
  codepanel run message <runId> <text...> [--mode steer|queue]
  codepanel run switch <runId> <agentId> [--reason text]
  codepanel run switch <runId> --cheaper [--reason text]
  codepanel run recover <runId> raise <usd>
  codepanel run recover <runId> cheaper
  codepanel tickets [--repo owner/name] [--search words] [--assignee person|agents] [--state open|closed] [--kind kind] [--cursor token] [--limit 1-100]
  codepanel inbox [--repo owner/name] [--search text] [--item <id>] [--cursor <nextCursor>]
  codepanel inbox [--wait [--known <keys>] [--timeout <secs>]]
  codepanel inbox answer allow|deny <runId:interruptId...> [--agent name]
  codepanel inbox dismiss <runId> [--undo]
  codepanel swarms
  codepanel agents
  codepanel agents create --name <n> --role <r> --provider <p> --model <m> [--mode-ceiling m] [--rules-preset p] [--effort e] [--instructions t] [--budget usd] [--harness h]
  codepanel agents update <agentId> [--name n] [--role r] [--provider p] [--model m] [--mode-ceiling m] [--rules-preset p] [--effort e] [--instructions t] [--budget usd] [--harness h]
  codepanel agents duplicate <agentId> [--name n]
  codepanel agents remove <agentId>
  codepanel teams
  codepanel teams create --name <n> --orchestrator <agentId> [--members id,id] [--rules <rules-json>] [--max-depth n] [--max-running n] [--max-subtasks n] [--run-usd usd] [--repo owner/name] [--default] [--review-subtasks off|blocking]
  codepanel teams update <teamId> [--name n] [--orchestrator id] [--members id,id] [--rules <rules-json>] [--max-depth n] [--max-running n] [--max-subtasks n] [--run-usd usd] [--repo owner/name|none] [--default] [--review-subtasks off|blocking]
  codepanel teams routing <teamId> [--mode record|configured] [--pin worker=id] [--no-pins]
  codepanel teams remove <teamId>
  codepanel keys order <provider> [--order primary_first|fallback_first] [--fallback on|off]
  codepanel records [--days 30|90] [--source all|own|external] [--detail] [--limit n] [--cursor c]
  codepanel route <owner/repo>
  codepanel connections
  codepanel connections add <name> --environment dev|staging|production --tools a,b [--read-only a] [--agents id,id] (--url <url> | -- <command> [args...])
  codepanel connections remove <name>
  codepanel gateway
  codepanel gateway set --account-id <id> --name <gateway> [--stored-keys on|off]
  codepanel gateway on|off
  codepanel setup [--saved]
  codepanel setup confirm openai.zero_data_retention off
  codepanel autopilot [pause [--reason text]|resume]
  codepanel autopilot day-cap [<usd>|default]
  codepanel autopilot permissions [remove <ruleId>]
  codepanel autopilot permissions allow <owner/name> <command...>
  codepanel autopilot permissions allow --run <runId> --interrupt <interruptId>
  codepanel defaults [set --new-thread <v> --swarm-worker <v> --planner <v> --fallback <v>]
  codepanel rules
  codepanel rules create ci_failed|pr_stalled|dependabot_pr|issue_labeled|schedule [--repo <owner/name>] [--name <text>] [--label <text>] [--idle-minutes <n>] [--schedule <cron>] [--prompt <text>] [--worker <worker>] [--task-usd <usd>] [--day-usd <usd>] [--max-concurrent <n>]
  codepanel rules update <ruleId> [--repo <owner/name>] [--name <text>] [--prompt <text>] [--worker <worker>] [--task-usd <usd>] [--day-usd <usd>] [--max-concurrent <n>]
  codepanel rules enable|disable|delete <ruleId>
  codepanel local-models [--probe]
  codepanel runners
  codepanel handoff <owner/name#123> --text <note> | --file <path|-> [--sha <commit>] [--agent name] [--author-agent name] [--author-model name]
  codepanel rounds <owner/name#123> <n|+n|stop|reset>
  codepanel ask <owner/name#123> [F3] <question> [--agent name] [--timeout <secs>]

  codepanel admin [overview]
  codepanel admin system|treasury|revenue|reviews|repos|agents|models|quality|evals
  codepanel admin audit [--limit n]
  codepanel admin users [--cursor c]
  codepanel admin user <login>
  codepanel admin comp <login> --reason <why> [--until YYYY-MM-DD]
  codepanel admin uncomp <login> --reason <why>
  codepanel admin credit <login> <amountUsd> --reason <why> [--request-id <id>]
  codepanel admin budget <login> <amount|none|default> --reason <why>
  codepanel admin purchase-limit <login> <amount|default> --reason <why>
  codepanel admin undo <auditId> --reason <why>
  codepanel admin refresh-models --reason <why>
  codepanel admin alert-test --reason <why>
  codepanel admin release <sessionId> --reason <why>
  codepanel admin inbox [--topic idea|bug|pricing|other]
  codepanel admin handle|unhandle <feedbackId> --reason <why>
  codepanel admin balance <provider> <amountUsd> --note <text> [--as-of YYYY-MM-DD]

--role sets a reviewer up from a role (see panel roles) and picks a model on its cost tier.
panel recommend proposes reviewers for a goal (cost picks tiers, quality picks roles and effort) and
changes nothing; panel apply writes it, to --repo's own panel only when --repo is given, and prints
the restore command that undoes it.
--panel defaults to your default panel. --agent defaults to $CODEPANEL_AGENT; set it when an
agent rates or asks, so its ratings are counted as an agent's (an agent's down rating with a reason
disputes the finding). Name the harness, e.g. claude-code; a Claude model id is read as claude-code
and kept as the model. ask waits for the answer (default 3 minutes). handoff gives the next review the author
agent's note: what it changed, tested, is unsure of and left out on purpose. --wait blocks until the latest review finishes, then prints it (exit 4 if the merge gate still blocks, 3 if --timeout passes first, 5 if CodePanel refused to review the commit).
After a push, add --sha <commit> so an older commit's finished review is not taken for the new one.
findings reopen undoes a dismissal, including one that kept a re-reported finding closed (the
review's "reported again and not reopened" line).
review --local prints the review brief to run on your own model before a push, free and with no review
started: each seat's prompt, the gate, the rubric and the learnings for the paths changed since the base
branch (or --paths), plus the base branch's .codepanel/rules.md. Run it in a fresh-context subagent.
review --local --submit sends what it found, as JSON ({"verdict", "findings": [{"file", "line", "severity",
"message", "fixed"}]}, or the findings array alone), for HEAD unless --sha names the commit. After exit 5
(CodePanel refused the commit), this is the step that lets nextAction move on.
A triggered review carries $TRACEPARENT (or --traceparent), returned by review as traceparent.
knowledge prints a repo's review rules, notes and verdicts as Markdown; knowledge set reads the whole
edited document from a file or stdin (-) and replaces the rules and notes with it.
plans lists your tracked plans (sub-plans too with --all); plan prints one with its steps and next action.
plan create saves a plan from create_plan's JSON ({ "title", "goal", "repo", "parentPlanId", "parentStep",
"steps": [{ "title", "detail", "acceptance" }] }). plan step moves a step: blocked, skipped, reopening and
starting out of order need --reason; done needs --evidence when the step has acceptance criteria.
Plan tracking is on only where the deployment sets PLAN_TRACKING=on.
feedback takes the words of a /feedback line: F3 up fixed, or F3 fixed when the reason settles the rating.
learn records a repo learning; an agent's (--agent, or $CODEPANEL_AGENT) waits for a person or
another identity on another pull request. learning L3 up confirms one, down turns it off.
quality prints verified precision per model and role (default 30 days, at most 90): only verdicts an
author agent cannot give itself count; "addressed by commit" is shown apart because complying inflates it.
It then prints convergence over the same window: rounds per merged pull request, how soon the gate went green,
and the rounds that ran after it was green (re-blocked when one reported a new warning), by what started them.
precision-audit prints the random-sample audit of posted findings: precision over the latest 150 a person
audited (target 70% at the interval's lower bound), each targeted bucket apart, then one week's draw with the
review page to rate each finding on. Only a person's rating there, or a /feedback reply without --agent, counts.
escapes prints what reviews missed: lines a reviewed pull request added that a fix or revert commit on the
default branch changed within 14 days of its merge, with no finding within 3 lines, and the rate per 100
reviewed pull requests merged (default 30 days, at most 90). escapes mark E3 marks one as not an escape: it is
kept and no longer counted; unmark takes that back.
presence sends one heartbeat from the checkout it runs in (reviews:write): its repository, branch and
changed files, read from git, plus --intent. It prints the other live agents and the files you both change.
The session key is --session-key, else agent:branch:folder (--agent defaults to cli).
task start queues an agent app task (tasks:write) for a coding agent (--coding-agent) or a team (--team; with neither, the
repository's team or the account's default) and wakes a local runner on this machine, which claims it; task get prints it with its
runs and their measures; task stop cancels it, and a running local run stops at its next step; task retry queues a failed
or stopped task again; task bulk stops or retries many tasks in one call.
swarms prints each team run, live first: its team, title, subtasks merged, running and failed, and spend against the team's cap.
inbox prints what waits on you across every run, most blocking first, with each item's targets and the call that
settles it, then a stats line; inbox --wait blocks until something new waits (pass the --known line it prints back to skip
what you already left for later); inbox answer allows or denies many interrupts at once (interrupts:answer); inbox dismiss takes an ended
run's item out (--undo puts it back).
run get prints a run with what it waits on and its diff summary; run wait blocks until it ends or needs you
(--until end: only the end), following this machine's runner when the run is on it; run answer allows or
denies what it waits on (interrupts:answer: tick it when you approve the login); run diff prints the committed branch's diff (--detail: the patch); run stop stops
the run and keeps its task. agents lists, creates, edits, copies and removes the account's coding agents.
teams does the same for teams: an orchestrator, the agents it hands subtasks to, --rules (a JSON array of
{match: path|work|context_over|cost_under, ..., agentId}) and the caps every run of it is held to.
keys order sets which of a provider's two keys the agent app tries first; the second key is added in Settings.
records prints each coding agent's record (default 30 days, or 90): pull requests, findings fixed and disputed,
rounds and spend per pull request, beside the account's; ? marks a sample too small to rank on. --cursor pages.
route prints what a task on a repository routes to now (its team's member, why, and the step up on a failed
check), each agent's record there, and the models no agent runs yet, with a cost range for a task there.
connections lists the MCP servers runs may call; add starts or calls the server here, pins each tool in --tools by
the hash of what it lists now, and saves it (agents:write); a changed tool is refused in runs until added again.
On production, only --read-only tools are offered. remove deletes one; a run's .mcp.json is only ever a proposal.
A token adds --url servers; a local program (-- <command>) is added by the account owner in the dashboard: add
is refused with 403 unless it only narrows one the owner added (same command, fewer --agents or --tools), prints
what the owner pastes there, and next: names the page.
gateway shows or sets the Cloudflare AI Gateway agent runs call their models through (agents:write); its token
is entered in the browser only (Settings → Provider keys), and a new account id or name drops it.
autopilot says whether the account's agents are paused; pause stops every agent at once (tasks:write): runs in
progress are stopped (their tasks stay retryable), and until resume no task is queued, no run starts and no model
call is made. resume lifts it, and queued tasks are claimed again.
autopilot day-cap reads what every run together may spend through the model proxy in a UTC day; an amount (at most
$1000) or default ($25) sets it (budget:write).
autopilot permissions lists the commands always allowed per repository; allow keeps one exact command (or the command of
a run's permission) as a standing allow, which needs a token with rules:write: no token gets it by default, since
it widens what agents run without asking. remove takes one back (tasks:write).
defaults shows the default worker per role; set changes the roles named (agents:write). Each value is auto,
agent:<id> or team:<id> (a team for --new-thread only). The desktop composer starts from --new-thread; the others
are kept for swarms and read by nothing yet.
rules lists, makes and changes autopilot rules: what starts a task on its own (tasks:write to change). A trigger is
ci_failed, pr_stalled (--idle-minutes), dependabot_pr, issue_labeled (--label) or schedule (--schedule, cron in UTC);
every other setting has a default. --repo takes owner/name, several comma-separated, or all; --worker takes auto,
agent:<id> or team:<id>. disable turns a rule off in one call; enable turns it back on.
local-models lists the free models on this machine a coding agent can use (provider local); --probe looks at
127.0.0.1 (Ollama, LM Studio, llama.cpp, MLX) first and reports what it finds (tasks:write).
runners lists the account's local runners, one per machine: online or offline, when each last checked in, and
the repositories it has a checkout for. A queued task starts on a runner online with a checkout of its repository.
spend explains the UTC month's model costs and coverage. optimize reads spend suggestions, verified
quality, provider health and balanced/economy panel alternatives for the named repository; it changes
no settings. Use panel apply --repo to change that repository, and save its JSON undo object.

budget prints the account's monthly budget and, given a repository, its own cap, with this month's
own-key spend, held and left; budget set changes them and prints both before and after. A cap is checked
as well as the account budget; --cap none leaves only the account budget.
auto-reload prints credits auto-reload; on, off and set change it (--pack 25|50|100|250, --cap at least
the pack) and print it before and after. While on, a balance below the threshold charges your saved card
for the pack plus the purchase fee, up to the cap's worth of credits a month.
credits-first prints whether reviews and agent calls spend CodePanel credits before your own provider keys (default on);
on, off and default change it. On, a reviewer runs on credits while the balance covers it, then on your key.
repos switches prints the review switches a repository can set for itself (REVIEW_CACHEABLE_PROMPTS,
REVIEW_REVIEWER_TOOLS, REVIEW_PRECISION_RULES, REVIEW_CHANGED_LINES, REVIEW_BASE_MERGE_SCOPE,
REVIEW_LEARNING_ATTRIBUTION, REVIEW_PROOF_GRADING, REVIEW_NOVEL_ESCALATION,
REVIEW_HOLD_LATER_SUGGESTIONS, REVIEW_CONFIRM_FIXES, REVIEW_PREFIX_DIAGNOSTICS,
REVIEW_ORCHESTRATOR_CACHE, REVIEW_CURRENT_PRACTICE, REVIEW_UNREVIEWED_FILES; the first and REVIEW_HOLD_LATER_SUGGESTIONS are
on by default, the rest off); repos set --switches sets them, default following the deployment again.
repos set runs on a token, which may tighten a repository's merge protections but not loosen them: a lower
--gate, a new --trusted-bots App, a dropped --escalate-to contact, --cross-family off or none, and
--auto-approve on are refused with 403 (nothing in the update is applied), and next: names the dashboard
page where a person makes the change.
admin is for operators of a deployment: it needs an admin token in CODEPANEL_ADMIN_TOKEN (minted on /admin).
Every admin write prints before and after and, when it can be reversed, the undo command. credit prints its
request id before it sends; pass it as --request-id to retry without applying twice. balance records a
provider's balance as read from its console (Treasury). release settles a review round stuck past its
lease (see admin reviews) as the watchdog would; it cannot be undone. inbox prints the messages sent through
the site's feedback form, newest first; handle marks one handled and unhandle puts it back (both audited).
quality prints the nightly rollup of review quality across every account: per model, findings, fixed,
dismissed, ratings and verified precision, then disputes by ruling and learnings. Counts only.
evals prints the latest benchmark, drift and eval workflow runs (needs ADMIN_GITHUB_ACTIONS_TOKEN set on the
deployment) and the command that shows the monthly eval envelope.
Add --json to any command for raw output.`;
