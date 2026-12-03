<script lang="ts">
  let {
    values,
    highlight = -1,
    tick = () => null,
    label,
  }: {
    values: number[];
    highlight?: number;
    tick?: (i: number) => string | null;
    label: string;
  } = $props();

  const max = $derived(Math.max(1, ...values));
</script>

<figure class="bars" aria-label={label}>
  <div class="plot" style="--n:{values.length}">
    {#each values as v, i}
      <div class="col">
        <div
          class="bar anim"
          class:hot={i === highlight}
          style="height:{Math.max(1.5, (v / max) * 100)}%; --i:{i}"
          title={String(v)}
        ></div>
      </div>
    {/each}
  </div>
  <div class="ticks" aria-hidden="true" style="--n:{values.length}">
    {#each values as _, i}
      <span>{tick(i) ?? ""}</span>
    {/each}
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
    gap: max(2px, 0.6cqw);
  }
  .plot {
    height: 26cqh;
    align-items: end;
    border-bottom: 2px solid currentColor;
  }
  .col {
    height: 100%;
    display: flex;
    align-items: flex-end;
  }
  .bar {
    width: 100%;
    background: currentColor;
    opacity: 0.35;
    transform-origin: bottom;
    animation: grow-y 700ms var(--ease-out) both;
    animation-delay: calc(var(--wipe-ms) * 0.55 + var(--i) * 22ms);
  }
  .bar.hot {
    opacity: 1;
    background: var(--accent, currentColor);
  }
  .ticks {
    margin-top: 6px;
    font-size: 0.625rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .ticks span {
    overflow: visible;
    width: 0;
  }
</style>
