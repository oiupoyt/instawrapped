<script lang="ts">
  import { tick } from "svelte";
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import Echo from "../components/Echo.svelte";
  import Sticker from "../components/Sticker.svelte";
  import { dateLabel, minutesLabel, num } from "../lib/format";
  import type { TimeSpent } from "../lib/types";

  let { time: t, enter, setModal }: { time: TimeSpent; enter: number; setModal: (open: boolean) => void } = $props();

  const hours = $derived(t.totalMinutes >= 120);
  const value = $derived(hours ? Math.round(t.totalMinutes / 60) : t.totalMinutes);

  let open = $state(false);
  let opener: HTMLButtonElement;
  let closer = $state<HTMLButtonElement>();

  async function show() {
    open = true;
    setModal(true);
    await tick();
    closer?.focus();
  }
  function hide() {
    open = false;
    setModal(false);
    opener.focus();
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      hide();
    } else if (e.key === "Tab") {
      // Close is the only control in the sheet, so focus stays on it.
      e.preventDefault();
      closer?.focus();
    }
  }
</script>

<Shape kind="half" x={90} y={66} size={56} rotate={-90} />
<Shape kind="ring" x={10} y={28} size={24} color="var(--pop2)" spin={24} delay={150} />
<Sticker text="estimate" center="EST." x={80} y={27} size={32} rotate={10} delay={350} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Time on Instagram</span></p>
  <p class="caption fade" style="--d:80ms">Roughly</p>
  <p class="display big" style="--chars:{Math.max(3, num(value).length)}">
    <Echo text={num(value)}><Count {value} delay={enter + 300} /></Echo>
  </p>
  <h2 class="display title mask" style="--d:150ms"><span>{hours ? "hours" : "minutes"}</span></h2>
  <p class="caption fade" style="--d:350ms">
    <span class="tape">About {minutesLabel(t.perDayMinutes)} a day. Most in one day: {minutesLabel(t.mostInOneDay.count)} on {dateLabel(
        t.mostInOneDay.name,
      )}.</span>
  </p>
  <p class="caption fade" style="--d:450ms">
    <span class="tape tape-pop">Browsing without tapping leaves no trace, so the real number is probably higher.</span>
  </p>
  <button class="how label fade" style="--d:600ms" bind:this={opener} onclick={show}>How we calculated this</button>
</div>

{#if open}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="how-title" tabindex="-1" onkeydown={key}>
    <h3 id="how-title" class="display">How we calculated this</h3>
    <p>
      Instagram's export does not include screen time, so this is an estimate built only from timestamps of things you
      did: {t.method.counted.join(", ")}.
    </p>
    <p>
      Actions less than {t.method.gapMinutes} minutes apart are grouped into one session. Each session counts from its
      first action to its last, plus {t.method.padMinutes} minute. That gave {num(t.sessions)} sessions; the longest was
      {minutesLabel(t.longestSessionMinutes)}.
    </p>
    <p>
      Scrolling, watching and reading leave no timestamp, so time spent only browsing is missing, and the real total is
      probably higher. Averages use the {num(t.daysCovered)} days of this range that your export covers.
    </p>
    {#if t.method.minutePrecision}
      <p>Your export is in HTML format, which gives times to the minute only, so each session can be a minute off.</p>
    {/if}
    <button class="close label" bind:this={closer} onclick={hide}>Close</button>
  </div>
{/if}

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.5cqh;
    padding-bottom: 3cqh;
  }
  .how {
    align-self: flex-start;
    min-height: 48px;
    padding: 0 18px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    background: var(--bg);
    color: var(--fg);
    margin-top: 1cqh;
  }
  .sheet {
    position: absolute;
    inset: auto 0 0 0;
    max-height: 86%;
    overflow-y: auto;
    padding: 28px 6cqw calc(env(safe-area-inset-bottom) + 24px);
    background: var(--ink);
    color: var(--cream);
    border-radius: 28px 28px 0 0;
    display: grid;
    gap: 14px;
    font-size: 0.9rem;
    z-index: 20;
    animation: fade-up 300ms var(--ease-out) both;
    --fg: var(--cream);
  }
  .sheet h3 {
    font-size: 2.2rem;
    color: #c8ff3d;
  }
  .close {
    justify-self: start;
    min-height: 48px;
    padding: 0 22px;
    border-radius: 999px;
    border: 0;
    background: #c8ff3d;
    color: var(--ink);
  }
</style>
