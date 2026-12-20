export interface Saved<T> {
  readonly value: T;
  readonly savedAs: number;
}

export class PaperFileGuard {
  #serial = 0;
  readonly #savedAs = new Map<string, number>();
  readonly #queues = new Map<string, Promise<unknown>>();

  async save<T>(sha256: string, write: () => Promise<T>): Promise<Saved<T>> {
    this.#serial += 1;
    const savedAs = this.#serial;
    this.#savedAs.set(sha256, savedAs);
    const value = await this.#queue(sha256, write);
    return { value, savedAs };
  }

  remove(sha256: string, savedAs: number, inUse: () => boolean, remove: () => Promise<void>): Promise<boolean> {
    return this.#queue(sha256, async () => {
      if ((this.#savedAs.get(sha256) ?? 0) > savedAs || inUse()) {
        return false;
      }
      await remove();
      return true;
    });
  }

  #queue<T>(sha256: string, task: () => Promise<T>): Promise<T> {
    const before = this.#queues.get(sha256) ?? Promise.resolve();
    const run = before.then(task, task);
    const settled = run.catch(() => undefined);
    this.#queues.set(sha256, settled);
    void settled.then(() => {
      if (this.#queues.get(sha256) === settled) {
        this.#queues.delete(sha256);
      }
    });
    return run;
  }
}
