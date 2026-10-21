export interface ComparisonTaskStatus {state:'idle'|'queued'|'running'|'completed'|'cancelled'|'failed';phase:string;elapsedMs:number;timeoutMs:number;noProgressTimeoutMs:number;pending:number}
