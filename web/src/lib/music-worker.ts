/// <reference lib="webworker" />
// Renders the music loop off the main thread and hands the samples back
// without copying (the arrays are transferred).

import { renderLoop } from "./synth";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<{ rate: number }>) => {
  const { left, right, length } = renderLoop(e.data.rate);
  scope.postMessage({ left, right, length, rate: e.data.rate }, [left.buffer, right.buffer]);
};
