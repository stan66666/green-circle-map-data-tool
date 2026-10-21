interface DataIpcRegistrar {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

export interface DataMaintenanceLease {
  release(blockUntilRestart?: boolean): void;
}

/** Admission boundary only: existing services still own their tasks and cancellation.
 * No deferred requests are replayed against a restored database.
 */
export class DataMaintenance {
  private owner: symbol | null = null;
  private stopping = false;
  private recoveryRequired = false;
  private maintenanceDone: Promise<void> = Promise.resolve();
  private readonly admitted = new Set<Promise<unknown>>();

  constructor(private readonly waitForBackgroundTasks: () => Promise<void>) {}

  run<T>(operation: () => T | Promise<T>): Promise<T> {
    if (this.recoveryRequired) return Promise.reject(new Error('资料恢复尚未完成，请重启应用后重试'));
    if (this.owner || this.stopping) return Promise.reject(new Error('正在维护资料或退出，请稍后重试'));
    // Register admission synchronously, before either the operation or maintenance yields.
    const task = Promise.resolve().then(operation);
    this.admitted.add(task);
    void task.then(() => this.admitted.delete(task), () => this.admitted.delete(task));
    return task;
  }

  async acquire(cancelWhileDraining?: () => void): Promise<DataMaintenanceLease> {
    if (this.recoveryRequired) throw new Error('资料恢复尚未完成，请重启应用后重试');
    if (this.owner || this.stopping) throw new Error('另一项资料维护或退出尚未结束，请稍后重试');
    const owner = Symbol('data-maintenance');
    this.owner = owner;
    let finishMaintenance!: () => void;
    this.maintenanceDone = new Promise(resolve => { finishMaintenance = resolve; });
    const lease = { release: (blockUntilRestart = false) => {
      if (this.owner !== owner) return;
      this.recoveryRequired ||= blockUntilRestart;
      this.owner = null;
      finishMaintenance();
    } };
    let cancelError: unknown;
    const cancel = () => {
      try { cancelWhileDraining?.(); } catch (error) { cancelError ??= error; }
    };
    // Previously admitted imports can start their parser after the first cancellation.
    // Keep cancelling only the caller-owned target while all admitted work drains.
    const timer = cancelWhileDraining ? setInterval(cancel, 50) : undefined;
    try {
      await Promise.resolve();
      cancel();
      await Promise.allSettled([...this.admitted]);
      // A successful startParsing IPC returns before its background task finishes.
      // Drain the actual service lifecycle after admitted commits can no longer start tasks.
      cancel();
      await this.waitForBackgroundTasks();
      if (cancelError) throw cancelError;
      return lease;
    } catch (error) {
      lease.release();
      throw error;
    } finally {
      if (timer) clearInterval(timer);
    }
  }

  async shutdown(stopTasks: () => Promise<void>): Promise<void> {
    this.stopping = true;
    // Quitting must not close the database during a backup copy or restore stage.
    await this.maintenanceDone;
    await stopTasks();
    await Promise.allSettled([...this.admitted]);
    await this.waitForBackgroundTasks();
  }

  guardIpc(ipc: DataIpcRegistrar): DataIpcRegistrar {
    return {
      handle: (channel, listener) => ipc.handle(channel, (event, ...args) =>
        this.run(() => listener(event, ...args))),
      removeHandler: (channel) => ipc.removeHandler(channel),
    };
  }
}
