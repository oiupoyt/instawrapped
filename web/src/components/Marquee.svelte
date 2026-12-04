<script lang="ts">
  // A strip of repeated text that scrolls forever. The content is rendered
  // twice so translating by -50% loops without a seam.
  let {
    text,
    y = 88,
    tilt = -6,
    speed = 14,
    inverse = false,
  }: { text: string; y?: number; tilt?: number; speed?: number; inverse?: boolean } = $props();

  const items = $derived(Array.from({ length: 6 }, () => text));
</script>

<div class="marquee anim" class:inverse aria-hidden="true" style="top:{y}%; --tilt:{tilt}deg">
  <div class="track" style="--speed:{speed}s">
    {#each [0, 1] as half (half)}
      <span class="half">
        {#each items as t, i (i)}<span class="item">{t}</span><span class="dot">✶</span>{/each}
      </span>
    {/each}
  </div>
</div>

<style>
  .marquee {
    position: absolute;
    left: -10%;
    width: 120%;
    transform: rotate(var(--tilt));
    background: var(--fg);
    color: var(--bg);
    padding: 1.1cqh 0;
    overflow: hidden;
    z-index: 1;
    animation: band-in 600ms var(--ease-out) both;
    animation-delay: calc(var(--enter) + 120ms);
  }
  .marquee.inverse {
    background: var(--pop);
    color: var(--on-pop);
  }
  .track {
    display: flex;
    width: max-content;
    animation: slide var(--speed) linear infinite;
    will-change: transform;
  }
  .half {
    display: flex;
  }
  .item {
    font-family: var(--display);
    font-weight: 800;
    font-stretch: 75%;
    font-size: min(7cqw, 4.2cqh);
    line-height: 1;
    text-transform: uppercase;
    white-space: nowrap;
    padding: 0 0.4em;
  }
  .dot {
    font-size: min(5cqw, 3cqh);
    align-self: center;
  }
  @keyframes slide {
    to {
      transform: translateX(-50%);
    }
  }
  @keyframes band-in {
    from {
      transform: rotate(var(--tilt)) translateX(-110%);
    }
  }
</style>
