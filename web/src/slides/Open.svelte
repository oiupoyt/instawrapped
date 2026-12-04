<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Marquee from "../components/Marquee.svelte";
  import Echo from "../components/Echo.svelte";

  let { owner, label, days }: { owner: string | null; label: string; days: number } = $props();
  const chars = $derived(Math.max(4, [...label].length));
</script>

<Shape kind="flower" x={94} y={30} size={70} spin={50} />
<Shape kind="blob" x={4} y={80} size={66} color="var(--pop2)" float delay={120} />
<Shape kind="ring" x={88} y={70} size={24} color="var(--pop)" delay={220} />

<div class="content wrap">
  <p class="fade"><span class="tape label">instawrapped</span></p>
  {#if owner}
    <p class="display hello mask" style="--d:100ms"><span>{owner},</span></p>
  {/if}
  <h1 class="display big year" style="--chars:{chars}">
    <Echo text={label} delay={150}><span class="mask"><span style="--d:150ms">{label}</span></span></Echo>
  </h1>
  <p class="caption fade" style="--d:450ms">
    <span class="tape">your year on Instagram is ready.</span>
  </p>
  <p class="caption fade" style="--d:600ms"><span class="tape tape-pop">{days} days, all from your own export.</span></p>
</div>

<Marquee text="DMs ✶ likes ✶ late nights ✶ reels" y={90} tilt={-5} />

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2cqh;
    padding-bottom: 12cqh;
  }
  .hello {
    font-size: min(13cqw, 7cqh);
    font-stretch: 100%;
    text-transform: none;
    overflow-wrap: anywhere;
  }
  .year {
    color: var(--pop);
  }
</style>
