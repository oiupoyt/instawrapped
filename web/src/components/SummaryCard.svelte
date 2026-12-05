<script lang="ts">
  import { tick } from "svelte";
  import { VARIANTS, cardBlob, cardRows, drawCard } from "../lib/card";
  import { reducedMotion } from "../lib/motion";
  import { shareTargets, siteUrl } from "../lib/invite";
  import type { Wrapped } from "../lib/types";

  let {
    wrapped,
    label,
    ownerPhoto = null,
    onreplay,
    onexit,
    setModal,
  }: {
    wrapped: Wrapped;
    label: string;
    ownerPhoto?: string | null;
    onreplay: () => void;
    onexit: () => void;
    setModal: (open: boolean) => void;
  } = $props();

  /** Text that goes with the card when it is shared. */
  const SHARE_TEXT = "My year on Instagram, wrapped. Make yours (it runs in your browser, nothing gets uploaded):";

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
    void ownerPhoto; // redraw once the photo has loaded
    const v = VARIANTS.find((x) => x.id === variant) ?? VARIANTS[0];
    const wait = firstDraw && !reducedMotion() ? 1150 : 0;
    firstDraw = false;
    const t = setTimeout(
      () =>
        drawCard(canvas, wrapped, label, hide, v, ownerPhoto).then(
          () => {
            drawn = true;
            // Encode now, not on tap: PNG encoding can take seconds on a slow
            // phone, and the share sheet only opens shortly after a tap.
            png = cardBlob(canvas);
          },
          (e) => (status = String(e)),
        ),
      wait,
    );
    return () => clearTimeout(t);
  });

  let png: Promise<Blob> | null = null;
  const image = () => (png ??= cardBlob(canvas));

  const fileName = $derived(`instawrapped-${label.replace(/[^\w-]+/g, "-").toLowerCase()}.png`);

  async function save() {
    const url = URL.createObjectURL(await image());
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status = "Saved to your downloads.";
  }

  const canCopyImage = typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function";
  const targets = shareTargets(siteUrl(), SHARE_TEXT);

  let sheet = $state(false);
  let opener: HTMLButtonElement;
  let firstAction = $state<HTMLButtonElement>();

  // Phones that can share files get the system share sheet with the image.
  // Elsewhere a panel offers copy, save and app links. Either way the image
  // goes only where the user sends it; this page uploads nothing.
  async function share() {
    status = "";
    if (typeof navigator.canShare === "function") {
      const file = new File([await image()], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: `${SHARE_TEXT} ${siteUrl()}` });
          return;
        } catch (e) {
          if ((e as DOMException).name === "AbortError") return;
        }
      }
    }
    sheet = true;
    setModal(true);
    await tick();
    firstAction?.focus();
  }

  function closeSheet() {
    sheet = false;
    setModal(false);
    opener.focus();
  }

  function sheetKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSheet();
    }
  }

  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image() })]);
      status = "Image copied. Paste it into any chat.";
    } catch {
      status = "This browser won't copy images. Save it instead.";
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
    <button class="primary label" bind:this={opener} onclick={share}>Share my wrapped</button>
    <button class="label" onclick={save}>Save PNG</button>
  </div>
  <div class="row fade" style="--d:420ms">
    <button class="label" onclick={onreplay}>Watch again</button>
    <button class="label" onclick={onexit}>Change range</button>
  </div>
  <p class="label status" aria-live="polite">{status}</p>
</div>

{#if sheet}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="share-title" tabindex="-1" onkeydown={sheetKey}>
    <h3 id="share-title" class="display">Share your wrapped</h3>
    <p class="hint">{hideNames ? "Names are hidden on this card." : "Your card shows names. Tick Hide names first if you'd rather not."}</p>
    <div class="actions">
      {#if canCopyImage}
        <button class="primary label" bind:this={firstAction} onclick={copyImage}>Copy image</button>
        <button class="label" onclick={save}>Save PNG</button>
      {:else}
        <button class="primary label" bind:this={firstAction} onclick={save}>Save PNG</button>
      {/if}
    </div>
    <p class="hint">Then send it with a link to instawrapped:</p>
    <ul class="apps">
      {#each targets as t (t.name)}
        <li><a class="label" href={t.href} target="_blank" rel="noopener noreferrer">{t.name}</a></li>
      {/each}
    </ul>
    <p class="hint small">These apps get the text and the link. Attach the image you copied or saved.</p>
    <p class="label status" aria-live="polite">{status}</p>
    <button class="label close" onclick={closeSheet}>Close</button>
  </div>
{/if}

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
  .sheet {
    position: absolute;
    inset: auto 0 0 0;
    max-height: 88%;
    overflow-y: auto;
    padding: 26px 6cqw calc(env(safe-area-inset-bottom) + 22px);
    background: var(--cream);
    color: var(--ink);
    border-radius: 28px 28px 0 0;
    display: grid;
    gap: 12px;
    z-index: 20;
    animation: fade-up 300ms var(--ease-out) both;
    --fg: var(--ink);
  }
  .sheet h3 {
    font-size: 2.2rem;
  }
  .sheet .hint {
    font-size: 0.9rem;
  }
  .sheet .small {
    font-size: 0.8rem;
  }
  .sheet .actions {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
  }
  .sheet button {
    border-color: var(--ink);
    color: var(--ink);
  }
  .sheet button.primary {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--cream);
  }
  .sheet .status {
    color: var(--ink);
  }
  .apps {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .apps a {
    display: inline-grid;
    place-items: center;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    background: #3d2bff;
    color: var(--cream);
    text-decoration: none;
  }
  .close {
    justify-self: start;
  }
</style>
