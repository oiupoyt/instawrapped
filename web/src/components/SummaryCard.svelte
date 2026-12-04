<script lang="ts">
  import { VARIANTS, cardBlob, cardRows, drawCard } from "../lib/card";
  import { reducedMotion } from "../lib/motion";
  import { INVITE_TEXT, siteUrl } from "../lib/invite";
  import type { Wrapped } from "../lib/types";

  let { wrapped, label, onreplay, onexit }: { wrapped: Wrapped; label: string; onreplay: () => void; onexit: () => void } =
    $props();

  let canvas: HTMLCanvasElement;
  let hideNames = $state(false);
  let variant = $state(VARIANTS[0].id);
  let status = $state("");

  // The first draw (~100 ms of canvas work on a slow phone) waits until the
  // slide's entrance has finished, then the card pops in.
  let firstDraw = true;
  let drawn = $state(false);
  $effect(() => {
    const hide = hideNames;
    const v = VARIANTS.find((x) => x.id === variant) ?? VARIANTS[0];
    const wait = firstDraw && !reducedMotion() ? 1150 : 0;
    firstDraw = false;
    const t = setTimeout(
      () =>
        drawCard(canvas, wrapped, label, hide, v).then(
          () => (drawn = true),
          (e) => (status = String(e)),
        ),
      wait,
    );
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
    status = "Saved to your downloads.";
  }

  const canShare = typeof navigator.canShare === "function";

  async function share() {
    const file = new File([await cardBlob(canvas)], fileName, { type: "image/png" });
    if (!navigator.canShare?.({ files: [file] })) return save();
    try {
      // Hands the image to the device's share sheet; nothing is uploaded by this page.
      await navigator.share({ files: [file], text: `${INVITE_TEXT} ${siteUrl()}` });
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") status = "Sharing failed. Use Save instead.";
    }
  }
</script>

<div class="wrap">
  <p class="fade"><span class="tape label">That's a wrap. Your card:</span></p>
  <canvas bind:this={canvas} class="card" class:drawn aria-label="Summary card preview"></canvas>
  <ul class="sr-only" aria-label="What the card shows">
    {#each cardRows(wrapped, hideNames) as r (r.label)}<li>{r.label}: {r.value}</li>{/each}
  </ul>
  <div class="controls fade" style="--d:250ms">
    <fieldset class="swatches">
      <legend class="label">Colour</legend>
      {#each VARIANTS as v (v.id)}
        <label class="swatch" style="--c:{v.bg}; --ring:{v.pop}">
          <input type="radio" name="variant" value={v.id} bind:group={variant} />
          <span class="sr-only">{v.name}</span>
        </label>
      {/each}
    </fieldset>
    <label class="toggle label">
      <input type="checkbox" bind:checked={hideNames} />
      <span class="box" aria-hidden="true"></span>
      Hide names
    </label>
  </div>
  <div class="row fade" style="--d:350ms">
    <button class="primary label" onclick={save}>Save PNG</button>
    {#if canShare}<button class="label" onclick={share}>Share</button>{/if}
  </div>
  <div class="row fade" style="--d:420ms">
    <button class="label" onclick={onreplay}>Watch again</button>
    <button class="label" onclick={onexit}>Change range</button>
  </div>
  <p class="label status" aria-live="polite">{status}</p>
</div>

<style>
  .wrap {
    position: relative;
    z-index: 2;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1.6cqh;
    min-height: 0;
  }
  .card {
    flex: 1;
    min-height: 0;
    width: 100%;
    object-fit: contain;
    rotate: -2deg;
    opacity: 0;
    scale: 0.6;
    transition:
      opacity 250ms var(--ease-out),
      scale 600ms var(--ease-pop);
  }
  .card.drawn {
    opacity: 1;
    scale: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
  .controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .swatches {
    border: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .swatches legend {
    float: left;
    margin-right: 6px;
  }
  .swatch {
    position: relative;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .swatch::before {
    content: "";
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--c);
    box-shadow: inset 0 0 0 6px var(--ring), 0 0 0 2px var(--cream);
  }
  .swatch input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .swatch:has(input:checked)::before {
    box-shadow: inset 0 0 0 6px var(--ring), 0 0 0 4px var(--cream);
    transform: scale(1.12);
  }
  .swatch:has(input:focus-visible) {
    outline: 3px solid var(--cream);
    outline-offset: 2px;
    border-radius: 50%;
  }
  .row {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
  }
  button {
    min-height: 50px;
    padding: 0 12px;
    border-radius: 999px;
    border: 3px solid var(--cream);
    background: none;
    color: var(--cream);
  }
  button.primary {
    background: #c8ff3d;
    border-color: #c8ff3d;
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
    width: 24px;
    height: 24px;
    border-radius: 7px;
    border: 3px solid var(--cream);
  }
  .toggle input:checked + .box {
    background: #c8ff3d;
    border-color: #c8ff3d;
    box-shadow: inset 0 0 0 4px var(--ink);
  }
  .toggle input:focus-visible + .box {
    outline: 3px solid var(--cream);
    outline-offset: 3px;
  }
  .status {
    min-height: 1.2em;
    color: #c8ff3d;
  }
</style>
