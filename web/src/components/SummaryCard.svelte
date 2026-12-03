<script lang="ts">
  import { cardBlob, drawCard } from "../lib/card";
  import type { Wrapped } from "../lib/types";

  let { wrapped, label, onreplay, onexit }: { wrapped: Wrapped; label: string; onreplay: () => void; onexit: () => void } =
    $props();

  let canvas: HTMLCanvasElement;
  let hideNames = $state(false);
  let status = $state("");

  let firstDraw = true;
  $effect(() => {
    const hide = hideNames;
    const wait = firstDraw ? 520 : 0;
    firstDraw = false;
    const t = setTimeout(() => drawCard(canvas, wrapped, label, hide).catch((e) => (status = String(e))), wait);
    return () => clearTimeout(t);
  });

  const fileName = $derived(`instawrapped-${label.replace(/[^\w-]+/g, "-").toLowerCase()}.png`);

  async function save() {
    const url = URL.createObjectURL(await cardBlob(canvas));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status = "Saved.";
  }

  const canShare = typeof navigator.canShare === "function";

  async function share() {
    const file = new File([await cardBlob(canvas)], fileName, { type: "image/png" });
    if (!navigator.canShare?.({ files: [file] })) return save();
    try {
      // Hands the image to the device's share sheet; nothing is uploaded by this page.
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") status = "Sharing failed. Use Save instead.";
    }
  }
</script>

<div class="wrap">
  <p class="label fade">Your card</p>
  <canvas bind:this={canvas} class="card fade" style="--d:100ms" aria-label="Summary card preview"></canvas>
  <div class="actions fade" style="--d:250ms">
    <label class="toggle label">
      <input type="checkbox" bind:checked={hideNames} />
      <span class="box" aria-hidden="true"></span>
      Hide names
    </label>
    <div class="row">
      <button class="primary label" onclick={save}>Save PNG</button>
      {#if canShare}<button class="label" onclick={share}>Share</button>{/if}
    </div>
    <div class="row">
      <button class="label" onclick={onreplay}>Watch again</button>
      <button class="label" onclick={onexit}>Change range</button>
    </div>
    <p class="label status" aria-live="polite">{status}</p>
  </div>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2cqh;
    min-height: 0;
  }
  .card {
    flex: 1;
    min-height: 0;
    width: 100%;
    object-fit: contain;
    object-position: left top;
  }
  .actions {
    display: grid;
    gap: 10px;
  }
  .row {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
  }
  button {
    min-height: 48px;
    padding: 0 12px;
    border: 2px solid var(--paper);
    background: none;
    color: var(--paper);
  }
  button.primary {
    background: var(--lime);
    border-color: var(--lime);
    color: var(--ink);
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    cursor: pointer;
  }
  .toggle input {
    position: absolute;
    opacity: 0;
  }
  .box {
    width: 22px;
    height: 22px;
    border: 2px solid var(--paper);
  }
  .toggle input:checked + .box {
    background: var(--lime);
    border-color: var(--lime);
    box-shadow: inset 0 0 0 4px var(--ink);
  }
  .toggle input:focus-visible + .box {
    outline: 3px solid var(--lime);
    outline-offset: 3px;
  }
  .status {
    min-height: 1.2em;
    color: var(--lime);
  }
</style>
