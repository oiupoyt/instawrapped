<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Heatmap from "../components/Heatmap.svelte";
  import Marquee from "../components/Marquee.svelte";

  let { heatmap }: { heatmap: number[][] } = $props();
</script>

<Shape kind="arch" x={88} y={26} size={30} />
<Marquee text="your week ✶ your week" y={78} tilt={4} inverse />

<div class="content wrap">
  <p class="fade"><span class="tape label">Your week</span></p>
  <h2 class="display title wide mask" style="--d:80ms"><span>When you're on</span></h2>
  <p class="caption fade" style="--d:200ms"><span class="tape">Each dot is one hour of one weekday. Bigger means busier.</span></p>
  <div class="grid"><Heatmap grid={heatmap} /></div>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1.8cqh;
    margin-top: 6cqh;
  }
  .wide {
    font-stretch: 100%;
    max-width: 8ch;
  }
  .grid {
    margin-top: 2cqh;
  }
</style>
