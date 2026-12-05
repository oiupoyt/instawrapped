<script lang="ts">
  import Open from "../slides/Open.svelte";
  import Messages from "../slides/Messages.svelte";
  import TopChat from "../slides/TopChat.svelte";
  import TopFive from "../slides/TopFive.svelte";
  import Streak from "../slides/Streak.svelte";
  import FirstLast from "../slides/FirstLast.svelte";
  import Reels from "../slides/Reels.svelte";
  import PeakHour from "../slides/PeakHour.svelte";
  import Week from "../slides/Week.svelte";
  import Night from "../slides/Night.svelte";
  import BusiestDay from "../slides/BusiestDay.svelte";
  import Emoji from "../slides/Emoji.svelte";
  import Words from "../slides/Words.svelte";
  import Personality from "../slides/Personality.svelte";
  import Likes from "../slides/Likes.svelte";
  import Liked from "../slides/Liked.svelte";
  import Follows from "../slides/Follows.svelte";
  import Time from "../slides/Time.svelte";
  import SummaryCard from "./SummaryCard.svelte";
  import Invite from "../slides/Invite.svelte";
  import { reducedMotion } from "../lib/motion";
  import { teaseMs, type Slide } from "../lib/slides";
  import type { Wrapped } from "../lib/types";

  let {
    slide,
    origin,
    wrapped,
    label,
    ownerPhoto,
    setModal,
    onreplay,
    onexit,
  }: {
    slide: Slide;
    /** Where the burst starts, in px inside the frame; null = no transition. */
    origin: { x: number; y: number } | null;
    wrapped: Wrapped;
    label: string;
    /** Object URL of your profile photo, when the export has one. */
    ownerPhoto: string | null;
    setModal: (open: boolean) => void;
    onreplay: () => void;
    onexit: () => void;
  } = $props();

  const d = $derived(slide.data);
  const still = reducedMotion();
  // Content waits for the burst transition, plus the tease when there is one.
  const enter = $derived(still ? 0 : slide.tease ? 300 + teaseMs : 300);
</script>

<section class="slide t-{slide.theme}" style="--enter:{enter}ms" aria-roledescription="slide">
  <!-- The slide's colour field. It grows from the tap point (transform only), then stays as the background. -->
  <span
    class="field"
    class:grow={origin !== null && !still}
    style={origin ? `left:${origin.x}px; top:${origin.y}px` : "left:50%; top:50%"}
    aria-hidden="true"
  ></span>
  <div class="body" style="--appear:{origin && !still ? 280 : 0}ms">
  {#if slide.tease && !still}
    <p class="tease" aria-hidden="true"><span class="display">{slide.tease}</span></p>
  {/if}
  {#if d.kind === "open"}<Open owner={d.owner} label={d.label} days={d.days} photo={ownerPhoto} />
  {:else if d.kind === "messages"}<Messages sent={d.sent} received={d.received} chats={d.chats} {enter} />
  {:else if d.kind === "top-chat"}<TopChat top={d.top} {enter} />
  {:else if d.kind === "top-five"}<TopFive list={d.list} />
  {:else if d.kind === "streak"}<Streak with={d.with} days={d.days} start={d.start} end={d.end} {enter} />
  {:else if d.kind === "first-last"}<FirstLast first={d.first} last={d.last} />
  {:else if d.kind === "reels"}<Reels received={d.received} sent={d.sent} top={d.top} {enter} />
  {:else if d.kind === "peak-hour"}<PeakHour hourly={d.hourly} peak={d.peak} />
  {:else if d.kind === "heatmap"}<Week heatmap={d.heatmap} />
  {:else if d.kind === "night"}<Night percent={d.percent} partner={d.partner} {enter} />
  {:else if d.kind === "busiest-day"}<BusiestDay day={d.day} month={d.month} {enter} />
  {:else if d.kind === "emoji"}<Emoji list={d.list} />
  {:else if d.kind === "words"}<Words list={d.list} distinct={d.distinct} />
  {:else if d.kind === "personality"}<Personality type={d.type} habits={d.habits} {enter} />
  {:else if d.kind === "content"}<Likes content={d.content} {enter} />
  {:else if d.kind === "liked"}<Liked list={d.list} />
  {:else if d.kind === "follows"}<Follows follows={d.follows} {enter} />
  {:else if d.kind === "time"}<Time time={d.time} {enter} {setModal} />
  {:else if d.kind === "summary"}<SummaryCard {wrapped} {label} {ownerPhoto} {onreplay} {onexit} {setModal} />
  {:else if d.kind === "invite"}<Invite {onreplay} />
  {/if}
  </div>
</section>

<style>
  .slide {
    position: absolute;
    inset: 0;
    color: var(--fg);
    overflow: hidden;
  }
  .body {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: calc(env(safe-area-inset-top) + 68px) 6cqw calc(env(safe-area-inset-bottom) + 4cqh);
    animation: appear 1ms linear both;
    animation-delay: var(--appear);
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  .field {
    position: absolute;
    width: 260cqh;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--bg);
    transform: translate(-50%, -50%);
    z-index: 0;
    pointer-events: none;
  }
  .field.grow {
    animation: field-grow 560ms cubic-bezier(0.65, 0, 0.35, 1) both;
  }
  @keyframes field-grow {
    from {
      transform: translate(-50%, -50%) scale(0);
    }
  }
  /* The tease holds the stage, then gets out of the way for the reveal. */
  .tease {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 0 8cqw;
    z-index: 10;
    background: var(--bg);
    animation: tease-out 400ms var(--ease-out) forwards;
    animation-delay: calc(var(--enter) - 360ms);
    pointer-events: none;
  }
  .tease span {
    font-size: min(10.5cqw, 6.5cqh);
    font-stretch: 100%;
    line-height: 1;
    text-transform: none;
    letter-spacing: -0.02em;
    animation: tease-in 600ms var(--ease-pop) both;
    animation-delay: 200ms;
  }
  @keyframes tease-in {
    from {
      opacity: 0;
      transform: translateY(30%) scale(0.92);
    }
  }
  @keyframes tease-out {
    to {
      opacity: 0;
      transform: scale(1.08);
      visibility: hidden;
    }
  }
</style>
