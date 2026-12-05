<script lang="ts">
  import { reducedMotion } from "../lib/motion";

  // Step-by-step export guide: one step per card, Back/Next, swipe on touch.
  // `taps` are the exact labels shown in Instagram, drawn as button chips so
  // people can match them on screen.
  let { onready }: { onready: () => void } = $props();

  interface Step {
    title: string;
    before: string;
    taps: string[];
    after?: string;
    theme: string;
  }

  const STEPS: Step[] = [
    {
      title: "Open Accounts Centre",
      before: "In the Instagram app, go to your profile and tap the menu (☰). Then tap:",
      taps: ["Accounts Centre"],
      after: "Newer versions of the app call it Meta Account.",
      theme: "t-pink",
    },
    {
      title: "Find the export",
      before: "Tap these, one after the other:",
      taps: ["Your information and permissions", "Export your information", "Create export"],
      theme: "t-lime",
    },
    {
      title: "Send it to your phone",
      before: "Choose your Instagram profile, then tap:",
      taps: ["Export to device"],
      theme: "t-orange",
    },
    {
      title: "Pick what to include",
      before: "Tap Customise information and keep these ticked:",
      taps: ["Messages", "Likes", "Comments", "Saved", "Followers and following", "Content", "Story interactions", "Personal information"],
      after: "You can untick everything else. It makes the export smaller and faster.",
      theme: "t-sky",
    },
    {
      title: "Set the options",
      before: "Date range: the year you want, or All time. Format and media quality:",
      taps: ["HTML", "Low"],
      after: "Instagram often switches the format to HTML even if you pick JSON, so instawrapped is built for HTML. Photos and videos aren't used, so Low quality is fine.",
      theme: "t-violet",
    },
    {
      title: "Wait for the email",
      before: "Tap the button below. Meta emails you when the export is ready, which can take from minutes to a few days.",
      taps: ["Start export"],
      after: "Download the zip from the email, then come back here. Big accounts get several zips; load them all at once.",
      theme: "t-cream",
    },
  ];

  let i = $state(0);
  let dir = $state(1);
  let listView = $state(false);
  let card = $state<HTMLElement>();
  const step = $derived(STEPS[i]);

  function go(n: number) {
    if (n < 0 || n >= STEPS.length) return;
    dir = n > i ? 1 : -1;
    i = n;
    // Keep focus on the card so screen readers and keyboards follow along.
    queueMicrotask(() => card?.focus({ preventScroll: true }));
  }

  let x0: number | null = null;
  function down(e: PointerEvent) {
    if (e.pointerType !== "mouse") x0 = e.clientX;
  }
  function up(e: PointerEvent) {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? i + 1 : i - 1);
  }
  const still = reducedMotion();
</script>

<div class="guide">
  <div class="bar" aria-hidden="true">
    {#each STEPS as _, n (n)}<span class:on={n <= i}></span>{/each}
  </div>

  {#if !listView}
    <!-- Swipe is a touch extra; Back and Next below are the accessible controls. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <article
      class="card {step.theme}"
      class:still
      style="--dir:{dir}"
      bind:this={card}
      tabindex="-1"
      aria-roledescription="step"
      aria-label="Step {i + 1} of {STEPS.length}: {step.title}"
      onpointerdown={down}
      onpointerup={up}
    >
      {#key i}
        <div class="inner">
          <p class="label count">Step {i + 1} of {STEPS.length}</p>
          <h3 class="display title">{step.title}</h3>
          <p class="text">{step.before}</p>
          <ul class="taps" aria-label="Tap">
            {#each step.taps as t (t)}<li class="tap">{t}</li>{/each}
          </ul>
          {#if step.after}<p class="text small">{step.after}</p>{/if}
        </div>
      {/key}
      <span class="num display" aria-hidden="true">{i + 1}</span>
    </article>

    <div class="nav">
      <button class="btn label" onclick={() => go(i - 1)} disabled={i === 0}>Back</button>
      {#if i < STEPS.length - 1}
        <button class="btn primary label" onclick={() => go(i + 1)}>Next step</button>
      {:else}
        <button class="btn primary label" onclick={onready}>I have my zip</button>
      {/if}
    </div>
    <p class="live sr-only" aria-live="polite">Step {i + 1} of {STEPS.length}: {step.title}</p>
  {:else}
    <ol class="list">
      {#each STEPS as s, n (s.title)}
        <li>
          <h3 class="display">{n + 1}. {s.title}</h3>
          <p>{s.before} <strong>{s.taps.join(", ")}</strong>.</p>
          {#if s.after}<p>{s.after}</p>{/if}
        </li>
      {/each}
    </ol>
    <button class="btn primary label" onclick={onready}>I have my zip</button>
  {/if}

  <button class="toggle label" onclick={() => (listView = !listView)}>
    {listView ? "Show one step at a time" : "Show all steps at once"}
  </button>
</div>

<style>
  .guide {
    display: grid;
    gap: 18px;
  }
  .bar {
    display: flex;
    gap: 6px;
  }
  .bar span {
    flex: 1;
    height: 6px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--fg) 30%, transparent);
  }
  .bar span.on {
    background: var(--fg);
  }
  .card {
    position: relative;
    overflow: hidden;
    min-height: 380px;
    padding: 26px 22px 30px;
    border-radius: 28px;
    background: var(--bg);
    color: var(--fg);
    touch-action: pan-y;
    outline: none;
  }
  .card:focus-visible {
    outline: 3px solid var(--fg);
    outline-offset: 4px;
  }
  .inner {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 14px;
    animation: step-in 420ms var(--ease-out) both;
  }
  .card.still .inner {
    animation: none;
  }
  @keyframes step-in {
    from {
      opacity: 0;
      transform: translateX(calc(var(--dir) * 18%));
    }
  }
  /* The step number sits in the top corner, beside the short "Step n of 6"
     line, so no paragraph ever runs over it. */
  .num {
    position: absolute;
    right: 14px;
    top: -0.12em;
    font-size: 6.5rem;
    line-height: 1;
    color: transparent;
    -webkit-text-stroke: 3px var(--fg);
    pointer-events: none;
  }
  /* Width-limited rather than padded: a padded box still spans the corner. */
  .count {
    justify-self: start;
  }
  .title {
    font-size: clamp(2.2rem, 10cqw, 3.4rem);
    font-stretch: 100%;
    line-height: 0.95;
    max-width: min(12ch, calc(100% - 5.5rem));
  }
  .text {
    max-width: 34ch;
    position: relative;
  }
  .small {
    font-size: 0.85rem;
  }
  .taps {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* Drawn like an app button so it is easy to spot the same label on screen. */
  .tap {
    padding: 10px 16px;
    border-radius: 14px;
    background: var(--ink);
    color: var(--cream);
    font-family: var(--display);
    font-weight: 700;
    font-size: 1.05rem;
    line-height: 1.15;
  }
  .t-cream .tap,
  .t-lime .tap,
  .t-sky .tap,
  .t-orange .tap,
  .t-pink .tap {
    box-shadow: 4px 4px 0 var(--pop2);
  }
  .nav {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: 10px;
  }
  .btn {
    min-height: 56px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    background: transparent;
    color: var(--fg);
  }
  .btn.primary {
    background: var(--fg);
    color: var(--bg);
  }
  .btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .toggle {
    justify-self: start;
    min-height: 44px;
    background: none;
    border: 0;
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
  .list {
    list-style: none;
    display: grid;
    gap: 18px;
  }
  .list h3 {
    font-size: 1.6rem;
    font-stretch: 100%;
  }
</style>
