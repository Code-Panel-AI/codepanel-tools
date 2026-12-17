export const ARTIFACT_USAGE = `  codepanel artifacts [owner/name] [--status draft|in_review|approved|superseded] [--kind adr|spec|rfc|plan]
  codepanel artifact <artifactId>
  codepanel artifact create|update|comment|decompose <file|->
  codepanel artifact resolve <artifactId> <commentId> [--note text] [--agent name]
  codepanel health <owner/name>
  codepanel governance <owner/name>
  codepanel governance preview <file|->
  codepanel governance supervision <owner/name>
  codepanel governance refresh <owner/name#pr>`;
