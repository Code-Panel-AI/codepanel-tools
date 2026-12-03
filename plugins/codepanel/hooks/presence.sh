#!/bin/sh
# Agent presence after a file edit (README.md, "What the hooks run and send").
# presence.mjs is bundled from apps/mcp/presenceHookMain.ts in codepanel-tools. Without Node or the script it does nothing.
# Claude Code sets CLAUDE_PLUGIN_ROOT for every plugin hook; outside it, say why the hook is skipped.
[ -n "${CLAUDE_PLUGIN_ROOT}" ] || { echo "codepanel presence hook skipped: CLAUDE_PLUGIN_ROOT is not set" >&2; exit 0; }
command -v node >/dev/null 2>&1 && [ -f "${CLAUDE_PLUGIN_ROOT}/hooks/presence.mjs" ] || exit 0
exec node "${CLAUDE_PLUGIN_ROOT}/hooks/presence.mjs"
