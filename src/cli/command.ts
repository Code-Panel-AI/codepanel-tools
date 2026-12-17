/** Every command the CLI parses (args.ts), as a discriminated union. */

import type { AdminCommand } from "./adminArgs";
import type { PeopleCommand } from "./adminPeopleArgs";
import type { AgentsCommand } from "./agentsCommand";
import type { ArtifactsCommand } from "./artifactsCommand";
import type { AutopilotCommand } from "./autopilotCommand";
import type { CloudSwarmCommand } from "./cloudSwarmCommand";
import type { ConnectionsCommand } from "./connectionsCommand";
import type { DecisionCommand } from "./decisionCommand";
import type { DefaultsCommand } from "./defaultsCommand";
import type { DevicesCommand } from "./devicesCommand";
import type { DoctorCommand } from "./doctorCommand";
import type { EnvironmentCommand } from "./environmentCommand";
import type { EscapesCommand } from "./escapesCommand";
import type { EventsCommand } from "./eventsCommand";
import type { AskCommand, FeedbackCommand } from "./feedbackArgs";
import type { FleetCommand } from "./fleetCommand";
import type { GatewayCommand } from "./gatewayCommand";
import type { HandoffCommand } from "./handoffArgs";
import type { InboxCommand } from "./inboxCommand";
import type { KnowledgeCommand } from "./knowledgeArgs";
import type { LearningCommand } from "./learningArgs";
import type { LocalModelsCommand } from "./localModelsCommand";
import type { MachinesCommand } from "./machinesCommand";
import type { OutcomesCommand } from "./outcomesCommand";
import type { PanelPlanCommand } from "./panelPlanCommand";
import type { PlanCommand } from "./planCommand";
import type { PolicyCommand } from "./policyCommand";
import type { PrecisionAuditCommand } from "./precisionAuditCommand";
import type { PresenceCommand } from "./presenceCommand";
import type { QualityCommand } from "./qualityCommand";
import type { RecordsCommand } from "./recordsCommand";
import type { ReviewCommand } from "./reviewArgs";
import type { RouteCommand } from "./routeCommand";
import type { RulesCommand } from "./rulesCommand";
import type { RunCommand } from "./runCommand";
import type { RunnersCommand } from "./runnersCommand";
import type { SessionCommand } from "./sessionCommand";
import type { SettingsCommand } from "./settingsCommand";
import type { SetupCommand } from "./setupArgs";
import type { SetupCheckCommand } from "./setupCommand";
import type { SpendCommand } from "./spendCommand";
import type { TaskCommand } from "./taskCommand";
import type { TeamsCommand } from "./teamsCommand";
import type { WorkloadIdentityCommand } from "./workloadIdentityCommand";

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
	| OutcomesCommand
	| RunnersCommand
	| MachinesCommand
	| DevicesCommand
	| WorkloadIdentityCommand
	| { kind: "help" }
	| { kind: "whoami" }
	| { kind: "billing" }
	| { kind: "models"; lowCost?: boolean }
	| { kind: "keys" }
	| { kind: "notifications" }
	| {
			kind: "login";
			url?: string;
			scopes?: string;
			for?: string;
			name?: string;
			allowFewerScopes: boolean;
	  }
	| { kind: "logout" }
	| DoctorCommand
	| SpendCommand
	| SetupCommand
	| PanelPlanCommand
	| ReviewCommand
	| FeedbackCommand
	| AskCommand
	| KnowledgeCommand
	| PlanCommand
	| PolicyCommand
	| { kind: "sharing"; source?: string }
	| { kind: "conversation"; source?: string }
	| ArtifactsCommand
	| LearningCommand
	| QualityCommand
	| PrecisionAuditCommand
	| EscapesCommand
	| EventsCommand
	| DecisionCommand
	| PresenceCommand
	| TaskCommand
	| SessionCommand
	| CloudSwarmCommand
	| RunCommand
	| InboxCommand
	| FleetCommand
	| AgentsCommand
	| TeamsCommand
	| SettingsCommand
	| AdminCommand
	| PeopleCommand
	| HandoffCommand;
