#!/bin/sh
# Just-in-time steering for git push, gh pr create and gh pr comment (README.md, "What the hooks run and send").
# steer.mjs is bundled from apps/mcp/steerHookMain.ts in codepanel-tools. Without Node or the script it does nothing.
# Claude Code sets CLAUDE_PLUGIN_ROOT for every plugin hook; outside it, say why the hook is skipped.
[ -n "${CLAUDE_PLUGIN_ROOT}" ] || { echo "codepanel steer hook skipped: CLAUDE_PLUGIN_ROOT is not set" >&2; exit 0; }
command -v node >/dev/null 2>&1 && [ -f "${CLAUDE_PLUGIN_ROOT}/hooks/steer.mjs" ] || exit 0
exec node "${CLAUDE_PLUGIN_ROOT}/hooks/steer.mjs"
