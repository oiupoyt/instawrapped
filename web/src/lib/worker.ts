/// <reference lib="webworker" />
// Runs wrapped-core (WASM) off the main thread. Files arrive as File handles;
// only zip indexes and the JSON entries the parser wants are ever read.

import init, { Session } from "../../pkg/wrapped_wasm.js";
import type { RangeOptions } from "./types";

export interface Item {
  file: File;
  path: string;
}

export type Request =
  | { id: number; type: "load"; items: Item[]; tz: string }
  | { id: number; type: "compute"; options: RangeOptions };

export type Reply =
  | { id: number; ok: true; result: string }
  | { id: number; ok: false; error: string }
  | { id: number; progress: { done: number; total: number } };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const ready = init();
let session: Session | null = null;

function load(id: number, items: Item[], tz: string): string {
  session?.free();
  session = new Session();
  const reader = new FileReaderSync();
  let read = 0;
  const failures: string[] = [];
  items.forEach((item, i) => {
    scope.postMessage({ id, progress: { done: i, total: items.length } } satisfies Reply);
    const path = item.path.toLowerCase();
    if (path.endsWith(".zip")) {
      try {
        read += session!.addZip(item.file);
      } catch (e) {
        failures.push(`${item.file.name}: ${String(e)}`);
      }
    } else if (Session.wants(item.path)) {
      session!.addFile(item.path, new Uint8Array(reader.readAsArrayBuffer(item.file)));
      read += 1;
    }
  });
  if (read === 0) {
    const why = failures.length ? ` (${failures.join("; ")})` : "";
    throw new Error(
      `No Instagram data found in that${why}. Pick the zip (or zips) Instagram emailed you, or the unzipped folder.`,
    );
  }
  session.finish();
  return session.summary(tz);
}

scope.onmessage = async (e: MessageEvent<Request>) => {
  const msg = e.data;
  try {
    await ready;
    let result: string;
    if (msg.type === "load") {
      result = load(msg.id, msg.items, msg.tz);
    } else {
      if (!session) throw new Error("No export loaded");
      result = session.compute(JSON.stringify(msg.options));
    }
    scope.postMessage({ id: msg.id, ok: true, result } satisfies Reply);
  } catch (err) {
    scope.postMessage({ id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies Reply);
  }
};
