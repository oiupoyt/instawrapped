<script lang="ts">
  import { PATHS, type ShapeKind } from "../lib/shapes";

  // Position and size are in percent of the slide; the outer box handles the
  // entrance, the inner one the idle motion, so the two transforms compose.
  let {
    kind,
    x,
    y,
    size,
    color = "var(--pop)",
    rotate = 0,
    spin = 0,
    float = false,
    delay = 0,
  }: {
    kind: ShapeKind;
    x: number;
    y: number;
    size: number;
    color?: string;
    rotate?: number;
    /** Seconds per full turn; 0 = still. Negative spins the other way. */
    spin?: number;
    float?: boolean;
    delay?: number;
  } = $props();

  const p = $derived(PATHS[kind]);
</script>

<div
  class="shape anim"
  aria-hidden="true"
  style="left:{x}%; top:{y}%; width:{size}cqw; --r:{rotate}deg; --d:{delay}ms; color:{color}"
>
  <div
    class="idle anim"
    class:spin={spin !== 0}
    class:float
    style="--spin:{Math.abs(spin)}s; --dir:{spin < 0 ? 'reverse' : 'normal'}"
  >
    <svg viewBox="0 0 100 100">
      {#if p.stroke}
        <path d={p.d} fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
      {:else}
        <path d={p.d} fill="currentColor" />
      {/if}
    </svg>
  </div>
</div>

<style>
  .shape {
    position: absolute;
    aspect-ratio: 1;
    transform: translate(-50%, -50%) rotate(var(--r));
    animation: shape-in 750ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + var(--d));
    pointer-events: none;
    z-index: 0;
  }
  .idle {
    width: 100%;
    height: 100%;
    will-change: transform;
  }
  .spin {
    animation: spin var(--spin) linear infinite var(--dir);
  }
  .float {
    animation: float 6s ease-in-out infinite alternate;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  @keyframes shape-in {
    from {
      transform: translate(-50%, -50%) rotate(calc(var(--r) - 90deg)) scale(0);
    }
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes float {
    from {
      transform: translateY(-4%) rotate(-4deg);
    }
    to {
      transform: translateY(4%) rotate(4deg);
    }
  }
</style>
