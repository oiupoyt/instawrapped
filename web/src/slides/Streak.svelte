<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import Echo from "../components/Echo.svelte";
  import { dateLabel } from "../lib/format";

  let { with: who, days, start, end, enter }: { with: string; days: number; start: string; end: string; enter: number } =
    $props();

  // One dot per day of the streak, capped so the chain stays readable.
  const CAP = 70;
  const shown = $derived(Math.min(days, CAP));
</script>

<Shape kind="blob" x={94} y={26} size={50} float />
<Shape kind="zigzag" x={12} y={92} size={42} color="var(--pop2)" delay={150} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Longest streak</span></p>
  <p class="display big" style="--chars:{Math.max(2, String(days).length)}">
    <Echo text={String(days)}><Count value={days} delay={enter + 300} /></Echo>
  </p>
  <h2 class="display title mask" style="--d:150ms"><span>days in a row</span></h2>
  <p class="caption fade" style="--d:350ms">
    <span class="tape">of messages with {who}, {dateLabel(start)} to {dateLabel(end)}.</span>
  </p>
  <div class="chain" aria-hidden="true">
    {#each Array(shown) as _, i (i)}<span class="link anim" style="--i:{i}"></span>{/each}
    {#if days > CAP}<span class="label more">+{days - CAP}</span>{/if}
  </div>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.8cqh;
  }
  .chain {
    display: flex;
    flex-wrap: wrap;
    gap: 1.2cqw;
    margin-top: 2cqh;
    align-items: center;
  }
  .link {
    width: 4.6cqw;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--fg);
    animation: pop-in 400ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + 500ms + var(--i) * 18ms);
  }
</style>
