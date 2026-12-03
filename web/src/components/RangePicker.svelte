<script lang="ts">
  import { untrack } from "svelte";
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

  const valid = $derived(mode === "year" || (start !== "" && end !== "" && start <= end));

  function play() {
    const opts: RangeOptions =
      mode === "year" ? { start: `${year}-01-01`, end: `${year}-12-31`, tz } : { start, end, tz };
    onplay(opts, rangeLabel(opts.start, opts.end));
  }
</script>

<main class="page">
  <header>
    <p class="label brand">Export loaded</p>
    <h1 class="display">Pick a range</h1>
    <p class="found">
      {num(summary.messages)} messages in {num(summary.threads)} chats and {num(summary.events)} other records{#if summary.firstDate && summary.lastDate},
        from {dateLabel(summary.firstDate, true)} to {dateLabel(summary.lastDate, true)}{/if}.
    </p>
  </header>

  <fieldset class="years">
    <legend class="label">Year</legend>
    {#each summary.years as y}
      <button
        class="chip display"
        aria-pressed={mode === "year" && year === y}
        onclick={() => {
          mode = "year";
          year = y;
        }}>{y}</button
      >
    {/each}
    <button class="chip label custom" aria-pressed={mode === "custom"} onclick={() => (mode = "custom")}>
      Custom range
    </button>
  </fieldset>

  {#if mode === "custom"}
    <div class="dates">
      <label class="label">From <input type="date" bind:value={start} min={summary.firstDate} max={end} /></label>
      <label class="label">To <input type="date" bind:value={end} min={start} max={summary.lastDate} /></label>
    </div>
  {/if}

  <label class="label tz">
    Time zone
    <select bind:value={tz}>
      {#each zones as z}<option value={z}>{z.replaceAll("_", " ")}</option>{/each}
    </select>
    <span class="hint">Days and hours are counted in this zone. It defaults to your device's.</span>
  </label>

  <button class="play label" disabled={!valid || busy} onclick={play}>{busy ? "Working…" : "Play my wrapped"}</button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if summary.warnings.length}
    <details>
      <summary class="label">{summary.warnings.length} file{summary.warnings.length > 1 ? "s" : ""} could not be read</summary>
      <ul>
        {#each summary.warnings as w}<li>{w}</li>{/each}
      </ul>
    </details>
  {/if}

  <button class="forget label" onclick={onforget}>Forget this export</button>
</main>

<style>
  .page {
    max-width: 640px;
    margin: 0 auto;
    min-height: 100dvh;
    padding: calc(env(safe-area-inset-top) + 32px) 20px calc(env(safe-area-inset-bottom) + 32px);
    display: grid;
    gap: 28px;
    align-content: center;
  }
  header {
    display: grid;
    gap: 12px;
  }
  .brand {
    color: var(--lime);
  }
  h1 {
    font-size: clamp(3rem, 14vw, 5.5rem);
  }
  .found {
    color: #cfcfcf;
  }
  fieldset {
    border: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  legend {
    margin-bottom: 10px;
  }
  .chip {
    min-height: 52px;
    min-width: 88px;
    padding: 6px 14px;
    background: none;
    border: 2px solid #3a3a3a;
    font-size: 1.6rem;
  }
  .chip.custom {
    font-size: 0.75rem;
  }
  .chip[aria-pressed="true"] {
    background: var(--lime);
    border-color: var(--lime);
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
    min-height: 48px;
    padding: 0 12px;
    background: #141414;
    border: 2px solid #3a3a3a;
    border-radius: 0;
    font-family: var(--mono);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
  }
  .hint {
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
    color: var(--dim);
  }
  .play {
    min-height: 60px;
    background: var(--lime);
    color: var(--ink);
    border: 0;
    font-size: 1rem;
  }
  .play:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .error {
    padding: 14px;
    border-left: 4px solid var(--orange);
    background: #1a0f0a;
  }
  details {
    color: var(--dim);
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
    color: var(--dim);
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
</style>
