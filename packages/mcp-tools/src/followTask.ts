/** The old name of `wait` with kind "task" (waitTool.ts), whose handler is waitTaskTool.ts. */
export const WAIT_FOR_TASK_TOOL = "wait_for_task";

/** A cloud task is claimed in seconds; one still queued after this has no runner, so waiting on is spend for nothing. */
export const QUEUED_LIMIT_MINUTES = 10;

/** The task link and next steps for a session that queued work. */
export function followTask(taskId: string) {
	return { taskUrl: taskUrl(taskId), nextAction: instructions(taskId) };
}

export function taskUrl(taskId: string): string {
	return `https://codepanel.ai/t/${encodeURIComponent(taskId)}`;
}

function instructions(taskId: string): string {
	return `Call wait with kind "task" and id ${taskId} now. Repeat only on timeout. On needs_you, stop waiting and show the owner the taskUrl and what needs attention. On ended, share taskUrl and the report, including verification and PR landing separately. Stop sooner, and tell the user where it stands, if it is still queued with no run after ${QUEUED_LIMIT_MINUTES} minutes (no runner has claimed it, so for a cloud task try retry_task once) or the user moves on; get_task ${taskId} reads the report later.`;
}
