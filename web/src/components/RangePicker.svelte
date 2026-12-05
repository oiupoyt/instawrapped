<script lang="ts">
  import { untrack } from "svelte";
  import Shape from "./Shape.svelte";
  import { dateLabel, num, rangeLabel } from "../lib/format";
  import type { RangeOptions, Summary } from "../lib/types";

  let {
    summary,
    tz = $bindable(),
    busy = false,
    error = "",
    onplay,
    onforget,
  }: {
    summary: Summary;
    tz: string;
    busy?: boolean;
    error?: string;
    onplay: (opts: RangeOptions, label: string) => void;
    onforget: () => void;
  } = $props();

  // App mounts a fresh picker per loaded export, so these only need the first summary.
  const initial = untrack(() => summary);
  let mode = $state<"year" | "custom">("year");
  let year = $state(initial.years[0] ?? new Date().getFullYear());
  let start = $state(initial.firstDate ?? "");
  let end = $state(initial.lastDate ?? "");

  const zones: string[] = (() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [tz];
    }
  })();

  const backwards = $derived(mode === "custom" && start !== "" && end !== "" && start > end);
  const valid = $derived(mode === "year" || (start !== "" && end !== "" && !backwards));

  function play() {
    const opts: RangeOptions = mode === "year" ? { start: `${year}-01-01`, end: `${year}-12-31`, tz } : { start, end, tz };
    onplay(opts, rangeLabel(opts.start, opts.end));
  }
</script>

<main class="page t-violet">
  <Shape kind="flower" x={92} y={10} size={44} spin={40} />
  <Shape kind="blob" x={4} y={92} size={38} color="var(--pop2)" float />
  <div class="inner">
    <header>
      <p class="fade"><span class="tape label">Export loaded{summary.owner ? `: hi, ${summary.owner}` : ""}</span></p>
      <h1 class="display mask"><span>Pick your year</span></h1>
      <p class="found fade" style="--d:150ms">
        <span class="tape">
          {num(summary.messages)} messages in {num(summary.threads)} chats and {num(summary.events)} other records{#if summary.firstDate && summary.lastDate},
            {dateLabel(summary.firstDate, true)} to {dateLabel(summary.lastDate, true)}{/if}.
        </span>
      </p>
    </header>

    <fieldset class="years">
      <legend class="sr-only">Range</legend>
      {#each summary.years as y, i (y)}
        <button
          class="chip display pop"
          style="--d:{200 + i * 80}ms; --tilt:{[-4, 3, -2, 4][i % 4]}deg"
          aria-pressed={mode === "year" && year === y}
          onclick={() => {
            mode = "year";
            year = y;
          }}>{y}</button
        >
      {/each}
      <button class="chip custom label pop" style="--d:{200 + summary.years.length * 80}ms" aria-pressed={mode === "custom"} onclick={() => (mode = "custom")}>
        Custom range
      </button>
    </fieldset>

    {#if mode === "custom"}
      <div class="dates">
        <label class="label">From <input type="date" bind:value={start} min={summary.firstDate} max={summary.lastDate} /></label>
        <label class="label">To <input type="date" bind:value={end} min={summary.firstDate} max={summary.lastDate} /></label>
      </div>
      {#if backwards}<p class="hint-err" role="status">The start date is after the end date. Swap them to continue.</p>{/if}
    {/if}

    <label class="label tz">
      Time zone
      <select bind:value={tz}>
        {#each zones as z (z)}<option value={z}>{z.replaceAll("_", " ")}</option>{/each}
      </select>
      <span class="hint">Days and hours are counted in this zone. It starts as your device's.</span>
    </label>

    {#if summary.notes.length}
      <div class="notes">
        <p class="label">{summary.format === "html" ? "HTML export" : "Good to know"}</p>
        {#each summary.notes as n (n)}<p>{n}</p>{/each}
      </div>
    {/if}

    <button class="play display" disabled={!valid || busy} onclick={play}>{busy ? "Wrapping…" : "Play my wrapped"}</button>
    {#if error}<p class="error" role="alert">{error}</p>{/if}

    {#if summary.warnings.length}
      <details>
        <summary class="label">{summary.warnings.length} file{summary.warnings.length > 1 ? "s" : ""} could not be read</summary>
        <ul>
          {#each summary.warnings as w (w)}<li>{w}</li>{/each}
        </ul>
      </details>
    {/if}

    <button class="forget label" onclick={onforget}>Forget this export</button>
  </div>
</main>

<style>
  .page {
    --enter: 0ms;
    position: relative;
    overflow: hidden;
    min-height: 100svh;
    background: var(--bg);
    color: var(--fg);
    container-type: inline-size;
    padding: calc(env(safe-area-inset-top) + 40px) 20px calc(env(safe-area-inset-bottom) + 40px);
    display: grid;
    align-items: center;
  }
  .inner {
    position: relative;
    z-index: 2;
    max-width: 640px;
    width: 100%;
    margin: 0 auto;
    display: grid;
    gap: 26px;
  }
  header {
    display: grid;
    gap: 14px;
  }
  h1 {
    font-size: min(19cqw, 6.5rem);
  }
  fieldset {
    border: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .chip {
    rotate: var(--tilt, 0deg);
    min-height: 64px;
    min-width: 108px;
    padding: 6px 18px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    background: transparent;
    font-size: 2.2rem;
  }
  .chip.custom {
    font-size: 0.8rem;
  }
  .chip[aria-pressed="true"] {
    background: var(--pop2);
    border-color: var(--pop2);
    color: var(--ink);
  }
  .dates {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .dates label,
  .tz {
    display: grid;
    gap: 6px;
  }
  input,
  select {
    min-height: 50px;
    padding: 0 14px;
    border-radius: 14px;
    background: var(--cream);
    color: var(--ink);
    border: 0;
    font-family: var(--mono);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
  }
  .hint {
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
  }
  .notes {
    display: grid;
    gap: 8px;
    padding: 16px 18px;
    border-radius: 18px;
    background: var(--cream);
    color: var(--ink);
    font-size: 0.85rem;
  }
  .hint-err,
  .error {
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--ink);
    color: var(--cream);
  }
  .play {
    min-height: 76px;
    border-radius: 999px;
    border: 0;
    background: var(--pop2);
    color: var(--ink);
    font-size: min(10cqw, 2.6rem);
    font-stretch: 100%;
  }
  .play:disabled {
    opacity: 0.55;
    cursor: default;
  }
  details {
    font-size: 0.85rem;
  }
  details ul {
    margin: 10px 0 0 18px;
  }
  .forget {
    justify-self: start;
    min-height: 44px;
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
</style>
