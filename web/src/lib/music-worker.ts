/// <reference lib="webworker" />
// Renders music sections off the main thread and hands the samples back
// without copying (the arrays are transferred).

import { SECTIONS, renderSection } from "./synth";

export interface SectionRequest {
  id: number;
  index: number;
  rate: number;
}

export type SectionReply =
  | { id: number; left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; length: number; rate: number; count: number }
  | { id: number; error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<SectionRequest>) => {
  const { id, index, rate } = e.data;
  try {
    const { left, right, length } = renderSection(index, rate);
    const reply: SectionReply = {
      id,
      left: left as Float32Array<ArrayBuffer>,
      right: right as Float32Array<ArrayBuffer>,
      length,
      rate,
      count: SECTIONS.length,
    };
    scope.postMessage(reply, [left.buffer, right.buffer]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies SectionReply);
  }
};
