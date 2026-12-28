# CodePanel

Agent-to-agent AI pull request review. When a pull request opens, a panel of
models reviews it in parallel, an orchestrator consolidates their findings,
and one review is posted to GitHub. This plugin lets Claude or Cursor act on that
review: wait for the verdict, read each finding (F1, F2, ...), fix it or
rebut it with evidence, and rate it, until the pull request is green.

You need a CodePanel account with the CodePanel GitHub App installed on the
repository. Sign up at [codepanel.ai](https://codepanel.ai).

## What it adds

| Part | Works in | What it does |
| --- | --- | --- |
| CodePanel connector (`.mcp.json`) | Chat, Cowork, Claude Code | The hosted MCP server at `https://codepanel.ai/mcp`. You sign in to CodePanel with OAuth the first time your agent uses it; the plugin holds no key and reads none from your machine. Tools include `wait`, `get_review`, `rate_finding` and the agent app's task tools. |
| `codepanel` skill | Everywhere | The review loop: wait for the round, verify each finding against the code, fix or rebut, rate every finding in one batch, stop at green. Works without the connector by reading the review comment with `gh` and replying with `/feedback`. |
| `codepanel-agent-app` skill | Everywhere | Hand a task to a CodePanel cloud coding agent, wait for the run, bring its permission questions to you to answer, and read its diff. |
| `codepanel-delegate` skill | Everywhere | Hand follow-up work from your session to a CodePanel cloud agent on a cheap open-weight model, with a brief, and read its report back. |
| `codepanel-setup` skill | Everywhere, when you run `/codepanel-setup` | Writes `.codepanel/rules.md` from the repository's own agent instructions, in one pull request. Claude may also start it when you ask it to set CodePanel up; it asks before opening the pull request if you did not ask for one. |

## Install

On claude.ai, add CodePanel from the plugin directory. In Claude Code:

```
/plugin install codepanel --marketplace Code-Panel-AI/codepanel-tools
```

On Claude Code before 2.1.275, add the marketplace first:
`claude plugin marketplace add Code-Panel-AI/codepanel-tools`, then
`claude plugin install codepanel@codepanel`.

In Cursor, add CodePanel from the marketplace once it is listed there. The plugin
follows Cursor's plugin reference (`.cursor-plugin/plugin.json`, with the
connector in `mcp.json`) and passes Cursor's template validator, but it has not
been run inside Cursor yet. Until it is listed, use the [one-click install](https://codepanel.ai/docs/cursor) and
`npx skills add Code-Panel-AI/codepanel-tools`.

Then ask your agent "address the CodePanel review on this pull request" or
"set up CodePanel in this repository".

## What it runs

Nothing of its own: the plugin is skills and a connector, with no hooks and
no scripts. When a skill uses `git` or `gh`, Claude runs them in your
session with your own GitHub sign-in, as it would any other command.

## Privacy and support

CodePanel's privacy policy: [codepanel.ai/privacy](https://codepanel.ai/privacy).
Documentation: [codepanel.ai/docs/coding-agents](https://codepanel.ai/docs/coding-agents).
Support: open an issue at
[github.com/Code-Panel-AI/codepanel-tools](https://github.com/Code-Panel-AI/codepanel-tools/issues).

## License

MIT. See [LICENSE](LICENSE).
