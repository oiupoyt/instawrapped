<script lang="ts">
  // Column chart in the text colour: the peak is solid, the rest outlined,
  // so every bar keeps full contrast against the field.
  let {
    values,
    highlight = -1,
    tick = () => null,
    label,
    height = 24,
  }: {
    values: number[];
    highlight?: number;
    tick?: (i: number) => string | null;
    label: string;
    height?: number;
  } = $props();

  const max = $derived(Math.max(1, ...values));
</script>

<figure class="bars" aria-label={label}>
  <div class="plot" style="--n:{values.length}; height:{height}cqh">
    {#each values as v, i (i)}
      <div class="col">
        <div
          class="bar anim"
          class:hot={i === highlight}
          style="height:{Math.max(3, (v / max) * 100)}%; --i:{i}"
        ></div>
      </div>
    {/each}
  </div>
  <div class="ticks" aria-hidden="true" style="--n:{values.length}">
    {#each values as _, i (i)}<span>{tick(i) ?? ""}</span>{/each}
  </div>
</figure>

<style>
  .bars {
    width: 100%;
  }
  .plot,
  .ticks {
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    gap: max(2px, 0.8cqw);
  }
  .plot {
    align-items: end;
  }
  .col {
    height: 100%;
    display: flex;
    align-items: flex-end;
  }
  .bar {
    width: 100%;
    border: max(1.5px, 0.45cqw) solid var(--fg);
    border-radius: 999px 999px 3px 3px;
    transform-origin: bottom;
    animation: grow-y 800ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + 300ms + var(--i) * 24ms);
  }
  .bar.hot {
    background: var(--fg);
  }
  .ticks {
    margin-top: 6px;
    font-size: 0.625rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .ticks span {
    width: 0;
  }
</style>
