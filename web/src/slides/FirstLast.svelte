<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import { dateTimeLabel } from "../lib/format";
  import type { MessageRef } from "../lib/types";

  let { first, last }: { first: MessageRef; last: MessageRef | null } = $props();
  const both = $derived(last && last.at !== first.at ? [first, last] : [first]);
</script>

<Shape kind="squiggle" x={86} y={26} size={36} rotate={8} />
<Shape kind="circle" x={96} y={90} size={46} color="var(--pop2)" delay={150} />

<div class="content head">
  <p class="fade"><span class="tape label">First and last</span></p>
  <h2 class="display title mask" style="--d:80ms"><span>How your year opened and closed</span></h2>
</div>

<div class="content thread">
  {#each both as m, i (m.at)}
    <figure class="pop" style="--d:{300 + i * 650}ms">
      <figcaption class="label"><span class="tape">{i === 0 ? "First message you sent" : "Last one"}</span></figcaption>
      <blockquote class="bubble">{m.text}</blockquote>
      <p class="meta label">to {m.to} · {dateTimeLabel(m.at)}</p>
    </figure>
  {/each}
</div>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: 1.4cqh;
    margin-top: 2cqh;
  }
  .title {
    max-width: 12ch;
  }
  .thread {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4cqh;
  }
  figure {
    display: grid;
    justify-items: end;
    gap: 1cqh;
  }
  figcaption {
    justify-self: start;
  }
  /* A sent-message bubble: tail at bottom right, like a DM you wrote. */
  .bubble {
    max-width: 82%;
    padding: 1.6cqh 5cqw;
    border-radius: 26px 26px 6px 26px;
    /* Text colours, not pops: the pair always passes contrast, whatever the theme. */
    background: var(--fg);
    color: var(--bg);
    font-family: var(--display);
    font-weight: 700;
    font-size: min(6.4cqw, 3.8cqh);
    line-height: 1.15;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta {
    font-size: 0.6875rem;
  }
</style>
