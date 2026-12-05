import type { Item, Reply, Request } from "./worker";
import type { RangeOptions, Summary, Wrapped } from "./types";

/** Omit that keeps each union member separate. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

type Pending = {
  resolve: (value: string | Blob | null) => void;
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
      if (!msg.ok) p.reject(new Error(msg.error));
      else p.resolve("image" in msg ? msg.image : msg.result);
    };
    this.worker.onerror = (e) => {
      const err = new Error(e.message || "The parser stopped unexpectedly");
      this.pending.forEach((p) => p.reject(err));
      this.pending.clear();
    };
  }

  private call(req: WithoutId<Request>, onProgress?: Pending["onProgress"]): Promise<string | Blob | null> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ ...req, id });
    });
  }

  async load(items: Item[], tz: string, onProgress?: Pending["onProgress"]): Promise<Summary> {
    return JSON.parse((await this.call({ type: "load", items, tz }, onProgress)) as string);
  }

  async compute(options: RangeOptions): Promise<Wrapped> {
    return JSON.parse((await this.call({ type: "compute", options })) as string);
  }

  /** An image from inside the export (the owner's profile photo), or null. */
  async image(path: string): Promise<Blob | null> {
    return (await this.call({ type: "image", path })) as Blob | null;
  }

  dispose() {
    this.worker.terminate();
    this.pending.clear();
  }
}
