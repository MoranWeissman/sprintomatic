import type { SprintContext } from '../../server/sprint-days';
export type { SprintContext, SprintDay } from '../../server/sprint-days';

export interface RunningTask {
  id: string;
  title: string;
  story: string;
  elapsedSec: number;
  estimateMin: number;
  started: string;
  focused?: boolean;
}

export interface DoneTask {
  id: string;
  title: string;
  effort: string;
}

export interface UpNextTask {
  id: string;
  title: string;
  estimate: string;
}

export interface DashboardData {
  user: string;
  sprint: SprintContext;
  syncedMinAgo: number;
  pendingChanges: number;
  running: RunningTask[];
  doneToday: DoneTask[];
  upNext: UpNextTask[];
}
