<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Clock from "../components/Clock.svelte";
  import { hourLabel } from "../lib/format";

  let { hourly, peak }: { hourly: number[]; peak: number } = $props();
  const label = $derived(hourLabel(peak));
</script>

<Shape kind="burst" x={92} y={28} size={30} spin={-36} />
<Shape kind="pill" x={92} y={92} size={44} rotate={-30} color="var(--pop2)" delay={150} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Peak hour</span></p>
  <h2 class="display big mask" style="--chars:{Math.max(4, label.length)}"><span>{label}</span></h2>
  <p class="caption fade" style="--d:200ms"><span class="tape">was when you showed up the most.</span></p>
  <div class="dial"><Clock {hourly} {peak} /></div>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.6cqh;
  }
  .dial {
    display: grid;
    place-items: center;
    margin-top: 3cqh;
  }
</style>
