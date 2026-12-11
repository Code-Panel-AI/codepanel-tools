/** Every command the CLI parses (args.ts), as a discriminated union. */

import type { AdminCommand } from "./adminArgs";
import type { AgentsCommand } from "./agentsCommand";
import type { AutopilotCommand } from "./autopilotCommand";
import type { CloudSwarmCommand } from "./cloudSwarmCommand";
import type { ConnectionsCommand } from "./connectionsCommand";
import type { DecisionCommand } from "./decisionCommand";
import type { DefaultsCommand } from "./defaultsCommand";
import type { EnvironmentCommand } from "./environmentCommand";
import type { EscapesCommand } from "./escapesCommand";
import type { AskCommand, FeedbackCommand } from "./feedbackArgs";
import type { FleetCommand } from "./fleetCommand";
import type { GatewayCommand } from "./gatewayCommand";
import type { HandoffCommand } from "./handoffArgs";
import type { InboxCommand } from "./inboxCommand";
import type { KnowledgeCommand } from "./knowledgeArgs";
import type { LearningCommand } from "./learningArgs";
import type { LocalModelsCommand } from "./localModelsCommand";
import type { PanelPlanCommand } from "./panelPlanCommand";
import type { PlanCommand } from "./planCommand";
import type { PrecisionAuditCommand } from "./precisionAuditCommand";
import type { PresenceCommand } from "./presenceCommand";
import type { QualityCommand } from "./qualityCommand";
import type { RecordsCommand } from "./recordsCommand";
import type { ReviewCommand } from "./reviewArgs";
import type { RouteCommand } from "./routeCommand";
import type { RulesCommand } from "./rulesCommand";
import type { RunCommand } from "./runCommand";
import type { RunnersCommand } from "./runnersCommand";
import type { SettingsCommand } from "./settingsCommand";
import type { SetupCommand } from "./setupArgs";
import type { SetupCheckCommand } from "./setupCommand";
import type { SpendCommand } from "./spendCommand";
import type { TaskCommand } from "./taskCommand";
import type { TeamsCommand } from "./teamsCommand";

export type Command =
	| RecordsCommand
	| RouteCommand
	| ConnectionsCommand
	| GatewayCommand
	| SetupCheckCommand
	| AutopilotCommand
	| DefaultsCommand
	| RulesCommand
	| EnvironmentCommand
	| LocalModelsCommand
	| RunnersCommand
	| { kind: "help" }
	| { kind: "whoami" }
	| { kind: "models"; lowCost?: boolean }
	| { kind: "keys" }
	| { kind: "login"; url?: string; scopes?: string; name?: string }
	| { kind: "logout" }
	| SpendCommand
	| SetupCommand
	| PanelPlanCommand
	| ReviewCommand
	| FeedbackCommand
	| AskCommand
	| KnowledgeCommand
	| PlanCommand
	| LearningCommand
	| QualityCommand
	| PrecisionAuditCommand
	| EscapesCommand
	| DecisionCommand
	| PresenceCommand
	| TaskCommand
	| CloudSwarmCommand
	| RunCommand
	| InboxCommand
	| FleetCommand
	| AgentsCommand
	| TeamsCommand
	| SettingsCommand
	| AdminCommand
	| HandoffCommand;
