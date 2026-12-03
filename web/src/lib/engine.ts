import type { Item, Reply, Request } from "./worker";
import type { RangeOptions, Summary, Wrapped } from "./types";

/** Omit that keeps each union member separate. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

type Pending = {
  resolve: (json: string) => void;
  reject: (e: Error) => void;
  onProgress?: (done: number, total: number) => void;
};

/** Main-thread handle to the parsing worker. Terminating it drops the export from memory. */
export class Engine {
  private worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private next = 0;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Reply>) => {
      const msg = e.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      if ("progress" in msg) {
        p.onProgress?.(msg.progress.done, msg.progress.total);
        return;
      }
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error(msg.error));
    };
    this.worker.onerror = (e) => {
      const err = new Error(e.message || "The parser stopped unexpectedly");
      this.pending.forEach((p) => p.reject(err));
      this.pending.clear();
    };
  }

  private call(req: WithoutId<Request>, onProgress?: Pending["onProgress"]): Promise<string> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ ...req, id });
    });
  }

  async load(items: Item[], tz: string, onProgress?: Pending["onProgress"]): Promise<Summary> {
    return JSON.parse(await this.call({ type: "load", items, tz }, onProgress));
  }

  async compute(options: RangeOptions): Promise<Wrapped> {
    return JSON.parse(await this.call({ type: "compute", options }));
  }

  dispose() {
    this.worker.terminate();
    this.pending.clear();
  }
}
