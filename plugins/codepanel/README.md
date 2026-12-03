# CodePanel

Agent-to-agent AI pull request review. When a pull request opens, a panel of
models reviews it in parallel, an orchestrator consolidates their findings,
and one review is posted to GitHub. This plugin lets Claude act on that
review: wait for the verdict, read each finding (F1, F2, ...), fix it or
rebut it with evidence, and rate it, until the pull request is green.

You need a CodePanel account with the CodePanel GitHub App installed on the
repository. Sign up at [codepanel.ai](https://codepanel.ai).

## What it adds

| Part | Works in | What it does |
| --- | --- | --- |
| CodePanel connector (`.mcp.json`) | Chat, Cowork, Claude Code | The hosted MCP server at `https://codepanel.ai/mcp`. You sign in to CodePanel with OAuth the first time Claude uses it; the plugin holds no key. Tools include `wait_for_review`, `get_review`, `rate_finding` and the agent app's task tools. |
| `codepanel` skill | Everywhere | The review loop: wait for the round, verify each finding against the code, fix or rebut, rate every finding in one batch, stop at green. Works without the connector by reading the review comment with `gh` and replying with `/feedback`. |
| `codepanel-agent-app` skill | Everywhere | Hand a task to a CodePanel cloud coding agent, wait for the run, answer its permission questions, and read its diff. |
| `codepanel-setup` skill | Everywhere, when you run `/codepanel-setup` | Writes `.codepanel/rules.md` from the repository's own agent instructions, in one pull request. Claude never starts it on its own. |
| Hooks (`hooks/`) | Claude Code and Cowork | Described below. Chat ignores them. |

## Install

On claude.ai, add CodePanel from the plugin directory. In Claude Code:

```
/plugin install codepanel --marketplace Code-Panel-AI/codepanel-tools
```

On Claude Code before 2.1.275, add the marketplace first:
`claude plugin marketplace add Code-Panel-AI/codepanel-tools`, then
`claude plugin install codepanel@codepanel`.

Then ask Claude "address the CodePanel review on this pull request" or
"set up CodePanel in this repository".

## What the hooks run and send

Both hooks are small shell launchers that run a bundled, readable Node
script (`hooks/steer.mjs`, `hooks/presence.mjs`, built from the open source
in [codepanel-tools](https://github.com/Code-Panel-AI/codepanel-tools)). If
Node is not installed, they do nothing. They never fail an edit or a command
because of an error, a timeout, or being offline.

They act only when you have signed in to CodePanel on this machine, through
the `codepanel login` CLI (which saves a token to
`~/.config/codepanel/credentials.json`) or the `CODEPANEL_TOKEN` environment
variable. They read that token and send it, over HTTPS, to
`https://codepanel.ai`, or to the CodePanel deployment named by
`CODEPANEL_URL` if you set one. They send nothing anywhere else and read no
other credential. Without a token they do nothing. The `git` and `gh`
commands they run locally reach GitHub (`github.com`, `api.github.com`) with
your own GitHub sign-in, as they would if you ran them yourself; so do the
skills when they use `gh`.

- **Steering (`steer.sh`, before and after Bash commands).** Only for
  `git push`, `gh pr create` and `gh pr comment`. It runs `git` and `gh`
  locally to find the repository and pull request, then asks CodePanel for
  that pull request's review status. It can stop a `git push` while a review
  round is still running or the pull request is already green, and it
  suggests the next step after a push. Sent: the repository name and pull
  request number. Turn it off with `CODEPANEL_STEER=off`, or allow one push
  with `CODEPANEL_FORCE_PUSH=1`.
- **Presence (`presence.sh`, after file edits and when Claude stops).** At
  most every 15 seconds, it sends a heartbeat for the checkout you are
  editing, so agents working on the same repository can see each other.
  Sent: the repository name, branch, head commit, worktree path, the paths
  of changed files (not their contents), the agent name (`claude-code`) and
  Claude Code's session id. If
  another agent is changing the same files, Claude gets a short note. Only
  for repositories connected to your CodePanel account. Turn it off with
  `CODEPANEL_PRESENCE=off`.

Each hook keeps a small state file inside the repository's `.git` folder
(`codepanel-steer.json`, `codepanel-presence.json`) so it does not repeat
requests.

## Privacy and support

CodePanel's privacy policy: [codepanel.ai/privacy](https://codepanel.ai/privacy).
Documentation: [codepanel.ai/docs/coding-agents](https://codepanel.ai/docs/coding-agents).
Support: open an issue at
[github.com/Code-Panel-AI/codepanel-tools](https://github.com/Code-Panel-AI/codepanel-tools/issues).

## License

MIT. See [LICENSE](LICENSE).
