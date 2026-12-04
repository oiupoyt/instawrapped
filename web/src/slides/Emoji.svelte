<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import { emojiGlyph, num } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { list }: { list: NameCount[] } = $props();

  // Runners-up sit around the winner like stickers on a laptop lid.
  const SPOTS = [
    { x: 16, y: 64, r: -14 },
    { x: 84, y: 62, r: 12 },
    { x: 28, y: 80, r: 8 },
    { x: 74, y: 80, r: -10 },
  ];
</script>

<Shape kind="flower" x={50} y={40} size={80} spin={45} />

<div class="hero pop" style="--d:100ms">
  <span class="winner">{emojiGlyph(list[0].name)}</span>
</div>

{#each list.slice(1, 5) as e, i (e.name)}
  {@const s = SPOTS[i]}
  <span class="chip pop" style="left:{s.x}%; top:{s.y}%; --tilt:{s.r}deg; --d:{500 + i * 120}ms">
    <span class="e">{emojiGlyph(e.name)}</span><span class="label">{num(e.count)}</span>
  </span>
{/each}

<div class="content foot">
  <p class="fade"><span class="tape label">Top emoji</span></p>
  <p class="caption fade" style="--d:300ms"><span class="tape">used {num(list[0].count)} times in messages you sent.</span></p>
</div>

<style>
  .hero {
    position: absolute;
    left: 50%;
    top: 40%;
    translate: -50% -50%;
    z-index: 2;
  }
  .winner {
    display: block;
    font-size: min(40cqw, 24cqh);
    line-height: 1.15;
  }
  .chip {
    position: absolute;
    translate: -50% -50%;
    rotate: var(--tilt);
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 1.2cqh 3cqw;
    background: var(--cream);
    color: var(--ink);
    border-radius: 999px;
    z-index: 2;
  }
  .e {
    font-size: min(10cqw, 6cqh);
    line-height: 1.1;
  }
  .foot {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 1.2cqh;
    padding-bottom: 2cqh;
    margin-top: 0;
    position: absolute;
    left: 6cqw;
    top: calc(env(safe-area-inset-top) + 64px);
  }
</style>
