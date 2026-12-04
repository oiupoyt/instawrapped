<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import Bars from "../components/Bars.svelte";
  import { monthTick, num } from "../lib/format";
  import type { Follows } from "../lib/types";

  let { follows: f, enter }: { follows: Follows; enter: number } = $props();

  const followed = $derived(f.followed !== null);
  const headline = $derived(f.followed ?? f.followersGained ?? 0);
  const series = $derived(f.followedByMonth ?? f.followersByMonth ?? []);
  const peak = $derived(series.reduce((best, m, i, all) => (m.count > all[best].count ? i : best), 0));
</script>

<Shape kind="circle" x={94} y={28} size={40} />
<Shape kind="squiggle" x={22} y={26} size={30} color="var(--pop2)" rotate={-25} delay={150} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Follows</span></p>
  <p class="display big" style="--chars:{Math.max(3, num(headline).length)}"><Count value={headline} delay={enter + 300} /></p>
  <p class="caption fade" style="--d:200ms">
    <span class="tape"
      >{followed ? "accounts you followed" : "new followers"}{#if followed && f.followersGained !== null}, and
        {num(f.followersGained)} new followers{/if}.</span
    >
  </p>
  <div class="chart">
    <Bars
      values={series.map((m) => m.count)}
      highlight={peak}
      tick={(i) => (series.length <= 12 ? monthTick(series[i].name) : null)}
      label={followed ? "Accounts followed per month" : "New followers per month"}
      height={22}
    />
  </div>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.6cqh;
    padding-bottom: 3cqh;
  }
  .chart {
    margin-top: 3cqh;
  }
</style>
