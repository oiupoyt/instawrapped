<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import { monthName } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { day, month, enter }: { day: NameCount; month: NameCount; enter: number } = $props();

  const date = $derived.by(() => {
    const [y, m, d] = day.name.split("-").map(Number);
    return new Date(y, m - 1, d);
  });
  const mon = $derived(date.toLocaleDateString([], { month: "short" }));
  const weekday = $derived(date.toLocaleDateString([], { weekday: "long" }));
</script>

<Shape kind="circle" x={92} y={28} size={44} />
<Shape kind="squiggle" x={14} y={88} size={46} color="var(--pop2)" rotate={-10} delay={150} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Busiest day</span></p>
  <!-- Tear-off calendar page. -->
  <div class="page pop" style="--d:150ms" role="img" aria-label="{weekday} {mon} {date.getDate()}">
    <span class="mon label">{mon} · {date.getFullYear()}</span>
    <span class="display day">{date.getDate()}</span>
    <span class="label wd">{weekday}</span>
  </div>
  <p class="caption fade" style="--d:450ms">
    <span class="tape"><Count value={day.count} delay={enter + 450} /> messages, likes, comments and saves in one day.</span>
  </p>
  <p class="caption fade" style="--d:600ms"><span class="tape tape-pop">Busiest month: {monthName(month.name)}.</span></p>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2.2cqh;
  }
  .page {
    align-self: flex-start;
    width: 62cqw;
    display: grid;
    justify-items: center;
    background: var(--cream);
    color: var(--ink);
    border-radius: 18px;
    overflow: hidden;
    rotate: -5deg;
    margin: 2cqh 0 2cqh 4cqw;
    box-shadow: 1.6cqw 1.6cqw 0 var(--fg);
  }
  .mon {
    width: 100%;
    text-align: center;
    padding: 1.2cqh 0;
    background: var(--ink);
    color: var(--cream);
  }
  .day {
    font-size: min(40cqw, 24cqh);
    line-height: 1;
    padding-top: 1cqh;
  }
  .wd {
    padding-bottom: 1.6cqh;
  }
</style>
