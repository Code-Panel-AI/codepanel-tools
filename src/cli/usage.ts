import { ARTIFACT_USAGE } from "./artifactUsage";

/** The text `codepanel help` prints, kept apart from the parser. */
export const USAGE = `codepanel — operate CodePanel from the terminal

Sign in with "codepanel login" (codepanel.ai; --url for another deployment), or set
CODEPANEL_TOKEN (cpk_… from Settings → API tokens), plus CODEPANEL_URL for a deployment
other than codepanel.ai; the environment takes precedence.

  codepanel login [--url <site url>] [--scopes read,reviews:write | --for setup] [--allow-fewer-scopes] [--name <label>]
  codepanel logout
  codepanel doctor [--fix] [--path <dir>] [--json]

  codepanel whoami
  codepanel billing
  codepanel repos [--connectable [--query <text>] [--owner <login>] [--limit <n>]]
  codepanel repos connect <owner/name>
  codepanel repos readiness <owner/name>
  codepanel repos setup <owner/name> [--cost low|medium|high] [--quality low|medium|high] [--max-auto-rounds <n>]
  codepanel repos disconnect <owner/name>
  codepanel repos resume <owner/name>
  codepanel repos set <owner/name> [--auto-review on|off] [--max-auto-rounds <n>|none] [--bot-max-rounds <n>|default] [--panel <id>|none]
                      [--step-back-after-rounds <n>|default] [--trusted-bots <login[bot],...>|none]
                      [--gate off|critical|warning_high|warning|all] [--gate-mode enforce|advisory|external] [--no-verdict pass|hold] [--inline-suggestions on|off] [--agent-files on|off]
                      [--auto-approve off] [--steward on|off] [--pause-on-red-main on|off] [--description-rules on|off]
                      [--switches NAME=on|off|default,...]
                      [--escalate-to <login,...>|none [--escalate-on upheld_critical,round_limit,step_back,novel]]
                      [--cross-family on|off|none [--full-lane-paths <glob,...>] [--full-lane-marker <text>]]
  codepanel repos switches <owner/name>
  codepanel spend <owner/name> [--json]
  codepanel optimize <owner/name> [--json]
  codepanel budget [owner/name]
  codepanel budget set [--monthly <usd>|default|none] [--repo <owner/name> --cap <usd>|none --agent-cap <usd>|none]
  codepanel auto-reload
  codepanel auto-reload on|off|set [--threshold <usd>] [--pack <usd>] [--cap <usd>]
  codepanel credits-first [on|off|default]
  codepanel credits-low [<usd>|off|default]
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
  codepanel panel update-member --reviewer <id> [--provider p --model m] [--effort e] [--name n] [--prompt text] [--instructions text] [--path-scope <json>] [--fallbacks provider/model,...|auto|none]
  codepanel panel orchestrator [--panel <id>] --provider <p> --model <m> [--effort e]
  codepanel panel set [--panel <id>] [--name n] [--budget <usd>|none]
  codepanel keys
  codepanel notifications
  codepanel review <owner/name#123> [--status-only | --detail] [--trigger [--traceparent <tp>]] [--panel <id>] [--wait [--timeout <secs>] [--sha <commit>]]
  codepanel request <request-id> [--wait [--timeout <secs>]] | <owner/name#123>
  codepanel review --local [owner/name] [--paths a,b]
  codepanel review --local --submit <file|-> [owner/name#123] [--sha <head-sha>] [--agent name]
  codepanel rounds [--repo owner/name] [--status active|completed|all] [--limit n]
  codepanel round <id> [--outputs]
  codepanel findings <owner/name#123> [--all] [--detail] [--file path] [--severity critical|warning|suggestion]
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
  codepanel sharing [file|-]   List results or send sharing JSON (sharing:manage)
  codepanel conversation [file|-]    List or send, open, edit and delete with JSON
${ARTIFACT_USAGE}
  codepanel learnings <owner/name>
  codepanel learn <owner/name> <text...> [--scope <path>] [--pr n] [--agent name]
  codepanel learning <owner/name> L3 up|down [--reason r] [--note text] [--pr n] [--agent name]
  codepanel quality <owner/name> [--days n]
  codepanel precision-audit <owner/name> [--week 2026-W43]
  codepanel escapes <owner/name> [--days n]
  codepanel escapes mark|unmark <owner/name> E3 [--note text] [--agent name]
  codepanel outcomes <owner/name> [--days n] [--kind incident|revert|fix_forward|canary_block|deploy_rollback] [--include-invalid]
  codepanel outcomes add <owner/name> --kind <k> --title <text> [--pr n] [--sha commit] [--note text] [--url url] [--external-id id] [--agent name]
  codepanel outcomes mark|unmark <owner/name> O3 [--note text] [--agent name]
  codepanel policy [show] <owner/name> [--refresh]
  codepanel policy security [owner/name]
  codepanel policy explain <owner/name#123> [--refresh]
  codepanel policy backtest <owner/name> [--file <path>] [--days n]
  codepanel policy break-glass <owner/name#123> --incident <id> [--reason <text>]
  codepanel policy proposals <owner/name> [--status open|all]
  codepanel policy check-baselines <owner/name>
  codepanel policy resolve-proposal <owner/name> --proposal <id> --status open|accepted|dismissed [--note <text>] [--agent <name>]
  codepanel decide <owner/name> <question...> [--depth auto|fast|panel] [--reversibility easy|moderate|hard] [--file file] [--option text]
  codepanel decisions [owner/name] [--status decided]
  codepanel decision get <id>
  codepanel decision override <id> <text...> [--reason text] [--learn]
  codepanel presence [--intent text] [--agent name] [--session-key key]
  codepanel projects
  codepanel peers [--status waiting|question|permission] [--order recent|waiting|deadline|longest|quietest] [--names omit] [--repo owner/name] [--search text] [--agent name] [--host session|runner|cloud]
  codepanel reviews [--view latest|open|blocked] [--repo owner/name] [--search text] [--cursor <c>]
  codepanel sessions [--view chats] [--search text] [--place this_mac|cloud] [--repo owner/name] [--group needs_you|open_pr|no_pr|done] [--cursor <c>]
  codepanel session <id>
  codepanel session start <owner/name> [--idempotency-key <key>] [--place this_mac|cloud] [--title <t>] [--coding-agent <id>] [--pr <n>] <prompt...>
  codepanel session message <id> <text...>
  codepanel session stop <id>

  codepanel task start <owner/name> [--idempotency-key <key>] [--coding-agent <id>] [--team <id>] [--host cloud|local] [--ticket <key>] [--artifact <id>] [--lane <l>] [--write-scope a,b] [--acceptance-command <cmd>] [--max-diff-lines <n>] [--allow-surface-growth] [--size 4gb|8gb|12gb|16gb|32gb|64gb] [--gpu] [--gpu-vram <GB>] [--provider cloudflare|fly|device] --title <title> <prompt...>
  codepanel task delegate <owner/name> [--idempotency-key <key>] --title <title> [--tier economy|balanced|frontier] [--base-branch <b> | --fork-run <runId>] [--context text] [--files a,b] [--constraints text] [--done-when text] [--acceptance-command <cmd>] [--no-land] [--session <key>] [--no-escalate] [--size <size>] [--provider cloudflare|fly] <prompt...>
  codepanel task delegate <owner/name> [--idempotency-key <key>] --title <title> --model <provider/id> <prompt...>
  codepanel task handoffs [--session <key>] [--repo <owner/name>] [--limit <n>]
  codepanel task get <taskId>
  codepanel task stop <taskId>
  codepanel task retry <taskId> [--host local|cloud] [--tier economy|balanced|frontier]
  codepanel task bulk stop|retry <taskId...>
  codepanel task report <taskId> --agent <name> --status succeeded|failed|stopped --summary <text> [--left <text>] [--needs-person "a; b"] [--pr n] [--model id]
  codepanel events
  codepanel events add <url> [--kind https|slack] [--events task.ended,run.ended,...] [--repo <owner/name>] [--description <text>]
  codepanel events delete|enable|test <endpointId>
  codepanel events deliveries <endpointId> [--state pending|delivered|failed] [--limit n]
  codepanel events redeliver <deliveryId>
  codepanel tasks [--cloud-health] [--status queued|running|paused|needs_you|succeeded|failed|stopped] [--repo owner/name]
                  [--search "title words"] [--host local|cloud] [--limit n] [--cursor c]
  codepanel run get|diff|evidence <runId> [--detail]
  codepanel run wait <runId> [--until attention|end] [--after <n>] [--timeout <secs>]
  codepanel run answer <runId> <interruptId> allow|deny [--agent name]
  codepanel run answer <runId> <interruptId> reply <text...> [--agent name]
  codepanel run checkpoints <runId>
  codepanel run rewind <runId> <turn>
  codepanel run stop|pause|resume <runId>
  codepanel run message <runId> <text...> [--mode steer|queue]
  codepanel run switch <runId> <agentId> [--reason text]
  codepanel run switch <runId> --cheaper [--reason text]
  codepanel run recover <runId> raise <usd>
  codepanel run recover <runId> cheaper
  codepanel tickets open "question" [choice1 [choice2]] [--details text] [--suggested-choice text] [--repo owner/name] [--assignee person|agents]
  codepanel tickets [--repo owner/name|none] [--search words] [--assignee person|agents] [--state open|closed|all] [--kind kind] [--cursor token] [--limit 1-100]
  codepanel inbox [--category questions|permissions|reviews|stops|blocking|alerts|design] [--activity] [--since epoch-ms [--activity-cursor token]] [--live-stats] [--repo owner/name|none] [--search text] [--item <id>] [--cursor <nextCursor>]
    Quote a chat reference for exact search, e.g. --search "[ticket:UUID]" or (Inbox only) "[inbox:encodedID]".
  codepanel inbox [--wait [--known <keys>] [--timeout <secs>]]
  codepanel inbox answer allow|deny <runId:interruptId...> [--agent name]
  codepanel inbox dismiss <runId> [--undo]
  codepanel swarms [--repo owner/name] [--state all|live|ended] [--search words] [--limit n] [--cursor c]
  codepanel cloud-swarm [list] [--limit <n>]
  codepanel cloud-swarm get <swarmId>
  codepanel cloud-swarm start --title <t> --prompt <p> <id=input...> [--worker-provider p] [--worker-model m] [--coordinator-provider p] [--coordinator-model m] [--concurrency n] [--max-usd usd]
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
  codepanel connections add <name> --environment dev|staging|production --url <url> [--agents id,id]
  codepanel connections remove <name>
  codepanel connections check <name> | --url <url>
  codepanel connections catalog [--category <category>]
  codepanel connections pause|resume <name>
  codepanel connections tool <name> <tool> [--approval allow|ask|off] [--read-only yes|no]
  codepanel connections approve <name> [tool...]
  codepanel gateway
  codepanel gateway set --account-id <id> --name <gateway> [--stored-keys on|off]
  codepanel gateway on|off
  codepanel setup [--saved]
  codepanel setup confirm openai.zero_data_retention off
  codepanel autopilot [pause [--reason text]|resume]
  codepanel autopilot mode [ask|auto|autopilot|full_access]
  codepanel autopilot day-cap [<usd>|default]
  codepanel autopilot ticket-cap [<usd>|off]
  codepanel autopilot permissions [remove <ruleId>]
  codepanel autopilot permissions allow <owner/name> <command...>
  codepanel autopilot permissions allow --run <runId> --interrupt <interruptId>
  codepanel defaults [set --new-thread <v> --swarm-worker <v> --planner <v> --fallback <v>]
  codepanel rules
  codepanel rules create ci_failed|review_blocked|pr_stalled|dependabot_pr|issue_labeled|schedule [--repo <owner/name>] [--name <text>] [--label <text>] [--idle-minutes <n>] [--schedule <cron>] [--prompt <text>] [--worker <worker>] [--task-usd <usd>] [--day-usd <usd>] [--max-concurrent <n>] [--host local|cloud]
  codepanel rules update <ruleId> [--repo <owner/name>] [--name <text>] [--prompt <text>] [--worker <worker>] [--task-usd <usd>] [--day-usd <usd>] [--max-concurrent <n>] [--host local|cloud]
  codepanel rules enable|disable|delete <ruleId>
  codepanel rules rotate-secret <ruleId>
  codepanel local-models [--probe]
  codepanel runners
  codepanel machines
  codepanel devices [--device-key key] [--project folder] [--source tool] [--status state]
  codepanel devices register <deviceKey> --name <n> --platform <p> --arch <a> --public-key <b64u> [--trust-tier personal_device|remote_vm|saas_connector] [--mode-ceiling m]
  codepanel devices uplink-lease <deviceKey>
  codepanel devices status <deviceKey>
  codepanel devices send-command <deviceKey> --command <json> | --file <path|->
  codepanel devices cancel <deviceKey> <commandId> [--reason <text>]
  codepanel devices keys
  codepanel devices register-key <keyId> --name <n> --public-key <b64u> [--enc-key <b64u>] [--trust-level standard|biometric]
  codepanel devices revoke-key <keyId>
  codepanel devices push-tokens
  codepanel devices register-push-token --key-id <id> --platform apns|fcm|webpush --token <tok> [--sandbox]
  codepanel devices delete-push-token <id>
  codepanel devices test-push [--title <t>] [--body <b>]
  codepanel devices sync [--after <seq>] [--limit <n>] [--topics <csv>]
  codepanel workload-identity [show]
  codepanel workload-identity revoke <runId> | --all
  codepanel workload-identity assertion <runId> --audience <url>
  codepanel env get <owner/name>
  codepanel env set <owner/name> [--setup <command>] [--verify "<cmd>;;<cmd>"] [--default-host local|cloud] [--size <size>] [--gpu] [--gpu-vram <GB>] [--provider <p>] [--no-machine] [--database] [--seed <command>] [--no-database]
  codepanel env secrets [--repo <owner/name>]
  codepanel env secret-delete <name> [--repo <owner/name>]
  codepanel handoff <owner/name#123> --text <note> | --file <path|-> [--sha <commit>] [--agent name] [--author-agent name] [--author-model name]
  codepanel rounds <owner/name#123> <n|+n|stop|reset>
  codepanel ask <owner/name#123> [F3] <question> [--agent name] [--timeout <secs>]

  codepanel admin [overview]
  codepanel admin actions
  codepanel admin ask <question>
  codepanel admin retry-disputes --reason <why>
  codepanel admin system|treasury|revenue|reviews|repos|agents|models|quality|evals
  codepanel admin audit [--limit n]
  codepanel admin users [--cursor c]
  codepanel admin user <login>
  codepanel admin people [--since 7d|30d|all] [--cursor c]
  codepanel admin person <userId|login>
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
  codepanel admin inbox --grouped [--status waiting|answered|resolved|all]
  codepanel admin answer-group <key> --body <text> --reason <why> [--resolve]
  codepanel admin resolve-group <key> --reason <why>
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
agent's note: what it changed, tested, is unsure of and left out on purpose. --wait pins the current GitHub commit unless --sha is supplied, waits for its review, then prints it (exit 4 if the merge gate still blocks, 3 if --timeout passes first, 5 if CodePanel refused to review the commit).
request prints where a request for a review stands (state, reason, next action); review --trigger prints its id.
After a push, add --sha <commit> so an older commit's finished review is not taken for the new one.
findings reopen undoes a dismissal, or the decision to keep a re-reported finding closed, dismissed or
fixed earlier (the review's "reported again and not reopened" line).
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
outcomes lists and records post-merge outcomes (incident, revert, fix_forward, canary_block, deploy_rollback);
outcomes mark O3 marks an outcome invalid so it is excluded from counts and DevEx revert rates (unmark restores).
presence sends one heartbeat from the checkout it runs in (reviews:write): its repository, branch and
changed files, read from git, plus --intent. It prints the other live agents and the files you both change.
The session key is --session-key, else agent:branch:folder (--agent defaults to cli). peers lists every agent
live on the account by repository (read): sessions, and cloud and runner runs until they end, with each pair
changing the same files.
sessions lists your sessions, newest first, each with one status (working, needs_you, in_review, ready, merged,
closed, finished, failed, stopped) and its next step; session <id> shows one. session start hands work to an agent (tasks:write) on
this Mac or in the cloud, the repository's default when --place is left out; session message reaches its agent
wherever it got to (a live run, its prompt, or a fresh start once it ended); session stop stops it.
task start queues an agent app task (tasks:write) for a coding agent (--coding-agent) or a team (--team; with neither, the
repository's team or the account's default). It runs in CodePanel's cloud unless --host local or the repository's environment
says otherwise; a local task wakes a runner on this machine, which claims it. task get prints it with its
runs and their measures; task stop cancels it, and a running local run stops at its next step; task retry queues a failed
or stopped task again. It can also resend a cloud task still queued after one minute.
task bulk stops or retries many tasks in one call. task report is how an agent outside CodePanel's
runners (Claude Code, Codex) ends a task it worked: it is recorded as a run, and task.ended goes to the event endpoints.
events manages where signed events go (task.ended, run.ended, review.completed, gate.changed, inbox.item_created);
events add prints the endpoint's signing secret once. Reads need read; changes need repos:write.
swarms searches team, title and repository before paging (12 by default, up to 100). Live runs first: its team, title, subtasks merged, running and failed, and spend against the team's cap.
inbox prints what waits on you across every run, most blocking first, with each item's targets and the call that
settles it, then a stats line; inbox --wait blocks until something new waits (pass the --known line it prints back to skip
what you already left for later); inbox answer allows or denies many interrupts at once (interrupts:answer); inbox dismiss takes an ended
run's item out (--undo puts it back).
run get prints a run with what it waits on and its diff summary, and for a blocked run its problem (see autopilot mode);
run checkpoints lists a run's turn checkpoints and rewind puts a local run's worktree back to one (run answer ... reply sends words for a question); run wait blocks until it ends or needs you
(--until end: only the end), following this machine's runner when the run is on it; run answer allows or
denies what it waits on (interrupts:answer: tick it when you approve the login); run diff prints the committed branch's diff (--detail: the patch); run stop stops
the run and keeps its task. agents lists, creates, edits, copies and removes the account's coding agents.
teams does the same for teams: an orchestrator, the agents it hands subtasks to, --rules (a JSON array of
{match: path|work|context_over|cost_under, ..., agentId}) and the caps every run of it is held to.
notifications prints the account's open problems CodePanel emails the owner about (a dead key, credits, the plan, the budget,
a lost repository, failing reviews), whether each was emailed, and the next step; relay each once.
keys order sets which of a provider's two keys the agent app tries first; the second key is added in Settings.
records prints each coding agent's record (default 30 days, or 90): pull requests, findings fixed and disputed,
rounds and spend per pull request, beside the account's; ? marks a sample too small to rank on. --cursor pages.
route prints what a task on a repository routes to now (its team's member, why, and the step up on a failed
check), each agent's record there, and the models no agent runs yet, with a cost range for a task there.
connections lists the MCP servers runs may call, each with its status and next step; add starts or calls the server
here, pins each tool in --tools by the hash of what it lists now, and saves it (agents:write); add --url without --tools
saves it and lets CodePanel's server check it and pin every tool (each asking first). check
lists what a server offers now and records it; catalog lists the directory of known servers; pause and resume stop and
restart offering its tools; tool sets one tool's approval (allow, ask, off) or read-only flag; approve re-pins the
named tools, or every changed one, at what the server lists now. A changed tool is skipped in runs until approved.
Credentials (a token, headers, an OAuth sign-in) and signing in as each run (WAG) are set by the account owner in
Settings → Connectors only.
On production, only --read-only tools are offered. remove deletes one; a run's .mcp.json is only ever a proposal.
A token adds --url servers; a local program (-- <command>) is added by the account owner in the dashboard: add
is refused with 403 unless it only narrows one the owner added (same command, fewer --agents or --tools), prints
what the owner pastes there, and next: names the page.
gateway shows or sets the Cloudflare AI Gateway agent runs call their models through (agents:write); its token
is entered in the browser only (Settings → Provider keys), and a new account id or name drops it.
autopilot says whether the account's agents are paused; pause stops every agent at once (tasks:write): runs in
progress are stopped (their tasks stay retryable), and until resume no task is queued, no run starts and no model
call is made. resume lifts it, and queued tasks are claimed again.
autopilot mode reads the account's permission mode; an argument sets it (agents:write): ask waits for you on every edit and
command, auto runs what the rules allow and waits on the rest, autopilot lets the policy decide what the rules leave to ask (no
entry is a refusal), full_access allows what no deny rule refuses. A run a permission blocked says why in run get and task get:
the action refused, the code and what decided it (rule id, mode, deadline), the mode and rules preset it ran under, and the next step.
autopilot day-cap shows the current and default daily limits for agent model calls across all runs (UTC).
Pass an amount up to $1000 or default to set it (budget:write). ticket-cap limits spend across one ticket's runs.
autopilot permissions lists the commands always allowed per repository; allow keeps one exact command (or the command of
a run's permission) as a standing allow, which needs a token with rules:write: no token gets it by default, since
it widens what agents run without asking. remove takes one back (tasks:write).
defaults shows the default worker per role; set changes the roles named (agents:write). Each value is auto,
agent:<id> or team:<id> (a team for --new-thread only). The desktop composer starts from --new-thread; the others
are kept for swarms and read by nothing yet.
rules lists, makes and changes autopilot rules: what starts a task on its own (tasks:write to change). A trigger is
ci_failed, pr_stalled (--idle-minutes), dependabot_pr, issue_labeled (--label) or schedule (--schedule, cron in UTC);
every other setting has a default. --repo takes owner/name, several comma-separated, or all; --worker takes auto,
agent:<id> or team:<id>; --host cloud runs its tasks in the cloud (local by default). disable turns a rule off in one call; enable turns it back on.
local-models lists the free models on this machine a coding agent can use (provider local); --probe looks at
127.0.0.1 (Ollama, LM Studio, llama.cpp, MLX) first and reports what it finds (tasks:write).
runners lists the account's local runners, one per machine: online or offline, when each last checked in, and
the repositories it has a checkout for. A queued task starts on a runner online with a checkout of its repository.
machines lists the sizes a task can ask for (--size on task start, task delegate and env set): which provider runs
each now and why not, plan hours an hour, whether your plan includes it, and your devices' memory and GPUs. A size
above the plan is refused with plan_required; --gpu (or --gpu-vram <GB>) sends the task to a device that has one.
devices lists connected workstations and Home Lab machines: online status, CPU/RAM workload, tracked sessions, auto-heal, and floating panel visibility; subcommands list/revoke device keys and inspect or cancel NodeDO commands.
workload-identity shows how a service trusts CodePanel runs as a Workload Authorization Grant issuer (pin iss and
the tenant claim, your account id, shown in Settings → API tokens) and the assertions signed lately; revoke cuts one run, or with --all
every run started until now, off at once (signed assertions expire within five minutes); assertion signs one for a
live run bound to --audience, the authorization server's issuer, and prints only the JWT (tasks:write).
spend explains the UTC month's model costs and coverage. optimize reads spend suggestions, verified
quality, provider health and balanced/economy panel alternatives for the named repository; it changes
no settings. Use panel apply --repo to change that repository, and save its JSON undo object.

budget shows daily and monthly room for agent calls, the account's monthly budget and, given a repository, its own cap, with this month's
own-key spend, held and left; budget set changes them and prints both before and after. A cap is checked
as well as the account budget; --cap none leaves only the account budget.
auto-reload prints credits auto-reload; on, off and set change it (--pack 25|50|100|250, --cap at least
the pack) and print it before and after. While on, a balance below the threshold charges your saved card
for the pack plus the purchase fee, up to the cap's worth of credits a month.
credits-first prints whether reviews and agent calls spend CodePanel credits before your own provider keys (default on);
on, off and default change it. On, a reviewer runs on credits while the balance covers it, then on your key.
credits-low prints the credit balance under which you are emailed once (default $5); an amount sets it,
off turns the alert off and default returns it to $5. Providers expose no balance for your own API keys.
repos switches prints the review switches a repository can set for itself (REVIEW_CACHEABLE_PROMPTS,
REVIEW_REVIEWER_TOOLS, REVIEW_PRECISION_RULES, REVIEW_CHANGED_LINES, REVIEW_BASE_MERGE_SCOPE,
REVIEW_LEARNING_ATTRIBUTION, REVIEW_PROOF_GRADING, REVIEW_NOVEL_ESCALATION,
REVIEW_HOLD_LATER_SUGGESTIONS, REVIEW_CONFIRM_FIXES, REVIEW_PREFIX_DIAGNOSTICS,
REVIEW_ORCHESTRATOR_CACHE, REVIEW_CURRENT_PRACTICE, REVIEW_UNREVIEWED_FILES, REVIEW_SEAT_PROBLEMS,
REVIEW_DELTA_FINDINGS, REVIEW_NO_REPOST_FIXED, REVIEW_AGREEMENT; the first and
REVIEW_HOLD_LATER_SUGGESTIONS are on by default, the rest off); repos set --switches sets them, default following the deployment again.
repos set runs on a token, which may tighten a repository's merge protections but not loosen them: a lower
--gate, a new --trusted-bots App, a dropped --escalate-to contact, --cross-family off or none, and
--auto-approve on are refused with 403 (nothing in the update is applied), and next: names the dashboard
page where a person makes the change.
admin is for operators of a deployment: it needs an admin token in CODEPANEL_ADMIN_TOKEN (minted on /admin).
actions prints what needs an operator, one item per problem, now before soon before fyi, each with why it
matters, the evidence and the command, page or owner step that fixes it. retry-disputes asks the orchestrator
again on every dispute whose retries ran out (audited; it cannot be undone). ask answers from the admin reads.
Every admin write prints before and after and, when it can be reversed, the undo command. credit prints its
request id before it sends; pass it as --request-id to retry without applying twice. balance records a
provider's balance as read from its console (Treasury). release settles a review round stuck past its
lease (see admin reviews) as the watchdog would; it cannot be undone. inbox prints the messages sent through
the site's feedback form, newest first; handle marks one handled and unhandle puts it back (both audited).
inbox --grouped prints the support desk by problem (agents' reports by tool and outcome; a person's form
message first), each with its key. answer-group replies on every waiting ticket of a group, up to 50, as a
single reply does (emailed, audited with your reason); --resolve resolves them too. resolve-group closes
them as a known issue without a reply. people prints who signed up in the window (default the last 7 days), newest first: how each signed in, where it was
last seen (device and a network cut to /24), how far it got toward a first review and where it is stuck, with
the window's funnel. person prints one account's sign-ins, connections, 30 days of activity and plan. Metadata only.
quality prints the nightly rollup of review quality across every account: per model, findings, fixed,
dismissed, ratings and verified precision, then disputes by ruling and learnings. Counts only.
evals prints the latest benchmark, drift and eval workflow runs (needs ADMIN_GITHUB_ACTIONS_TOKEN set on the
deployment) and the command that shows the monthly eval envelope.
doctor checks the current repository and local machine for multi-agent worktree hazards without needing a login: prunable git worktrees, parallel checkout and fsmonitor config, heavy directories in .worktreeinclude, oversized AGENTS.md or CLAUDE.md files, iCloud-synced Desktop/Documents checkouts and macOS Time Machine exclusions on .dev-local and ~/.codepanel/runner. Pass --fix to prune stale worktree metadata, enable repo-local checkout.workers and core.fsmonitor, and apply non-blocking xattr Time Machine exclusions.
Add --json to any command for raw output.`;
