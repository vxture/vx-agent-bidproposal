export interface WorkflowItem {
  id: string; label: string; description: string;
  state: 'pending' | 'active' | 'blocked' | 'complete';
  valid: boolean; stale: boolean; count: number; reason: string; target: string;
  reportReady?: boolean; unavailable?: boolean;
  execution?: 'idle' | 'running' | 'waiting' | 'paused' | 'error';
  startedAt?: string; completedAt?: string; historicalCompletedAt?: string;
}
export interface WorkflowStatus {
  schemaVersion: 1; items: WorkflowItem[]; recommended: string; complete: boolean;
}
export const WORKFLOW_STAGES: { id: string; label: string; description: string }[];
export function inspectWorkflow(runtime: { request(method: string, path: string): Promise<any> }): Promise<WorkflowStatus>;
export function workflowRecord(status: WorkflowStatus, historic?: { recordedAt?: string }): {
  stage: string; stageIndex: number; completed: number; completedStages: number[];
  recordedAt?: string; complete: boolean;
};
