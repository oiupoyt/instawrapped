<script lang="ts">
  import Count from "./Count.svelte";
  import Bars from "./Bars.svelte";
  import Heatmap from "./Heatmap.svelte";
  import SummaryCard from "./SummaryCard.svelte";
  import type { Slide } from "../lib/slides";
  import type { Wrapped } from "../lib/types";
  import { dateLabel, dateTimeLabel, hourLabel, hourTick, minutesLabel, monthName, monthTick, num, secondsLabel } from "../lib/format";

  let {
    slide,
    wrapped,
    label,
    setModal,
    onreplay,
    onexit,
  }: {
    slide: Slide;
    wrapped: Wrapped;
    label: string;
    setModal: (open: boolean) => void;
    onreplay: () => void;
    onexit: () => void;
  } = $props();

  const d = $derived(slide.data);
  let help = $state(false);

  function openHelp(open: boolean) {
    help = open;
    setModal(open);
  }

  const chars = (s: string) => Math.max(2, [...s].length);
  const pct = (n: number) => `${n.toFixed(n < 10 ? 1 : 0)}%`;
</script>

<section class="slide t-{slide.theme}" aria-roledescription="slide">
  {#if d.kind === "open"}
    <p class="kicker label fade">instawrapped</p>
    <div class="body">
      <p class="lead fade" style="--d:0ms">Your Instagram</p>
      <h1 class="display big mask" style="--chars:{chars(d.label)}"><span>{d.label}</span></h1>
      <p class="lead fade" style="--d:200ms">{num(d.days)} days, read from your own data export.</p>
    </div>
    <p class="foot label fade" style="--d:500ms">Tap or press → to start. Hold to pause.</p>
  {:else if d.kind === "messages"}
    <p class="kicker label fade">Messages</p>
    <div class="body">
      <p class="lead fade">You sent</p>
      <p class="display big" style="--chars:{chars(num(d.sent))}"><Count value={d.sent} /></p>
      <p class="lead fade" style="--d:300ms">
        messages, and got {num(d.received)} back across {num(d.chats)} chats.
      </p>
    </div>
    <div class="split fade" style="--d:500ms" aria-hidden="true">
      <div class="part anim" style="flex:{d.sent}"><span class="label">Sent {Math.round((d.sent * 100) / (d.sent + d.received))}%</span></div>
      <div class="part ghost anim" style="flex:{d.received}"><span class="label">Received</span></div>
    </div>
  {:else if d.kind === "top-chat"}
    <p class="kicker label fade">Your number one</p>
    <div class="body">
      <p class="lead fade">The person you talked to most</p>
      <h2 class="display name mask" style="--chars:{chars(d.top.name)}"><span>{d.top.name}</span></h2>
      <p class="lead fade" style="--d:250ms"><strong><Count value={d.top.total} /></strong> messages between you</p>
    </div>
    <ol class="rank fade" style="--d:450ms">
      {#each d.list.filter((c) => c.name !== d.top.name).slice(0, 4) as c, i}
        <li>
          <span class="n">{i + 2}</span>
          <span class="who">{c.name}{c.isGroup ? " (group)" : ""}</span>
          <span class="v">{num(c.total)}</span>
          <span class="meter anim" style="--w:{c.total / d.top.total}; --i:{i}"></span>
        </li>
      {/each}
    </ol>
  {:else if d.kind === "streak"}
    <p class="kicker label fade">Longest streak</p>
    <div class="body">
      <p class="display big" style="--chars:{chars(String(d.days))}"><Count value={d.days} /></p>
      <h2 class="display mid mask" style="--d:150ms"><span>days in a row</span></h2>
      <p class="lead fade" style="--d:350ms">of messages with <strong>{d.with}</strong>, {dateLabel(d.start)} to {dateLabel(d.end)}.</p>
    </div>
  {:else if d.kind === "first-last"}
    <p class="kicker label fade">First and last</p>
    <div class="body quotes">
      <figure class="fade">
        <figcaption class="label">First message you sent · {dateTimeLabel(d.first.at)}</figcaption>
        <blockquote>{d.first.text}</blockquote>
        <p class="to">to {d.first.to}</p>
      </figure>
      {#if d.last && d.last.at !== d.first.at}
        <figure class="fade" style="--d:600ms">
          <figcaption class="label">Last one · {dateTimeLabel(d.last.at)}</figcaption>
          <blockquote>{d.last.text}</blockquote>
          <p class="to">to {d.last.to}</p>
        </figure>
      {/if}
    </div>
  {:else if d.kind === "reels"}
    <p class="kicker label fade">Reels in your DMs</p>
    <div class="body">
      <p class="display big" style="--chars:{chars(num(d.received))}"><Count value={d.received} /></p>
      <p class="lead fade" style="--d:200ms">reels sent to you. You sent {num(d.sent)}.</p>
      {#if d.top}
        <p class="lead fade" style="--d:400ms">Your top supplier</p>
        <h2 class="display name small mask" style="--d:400ms; --chars:{chars(d.top.name)}"><span>{d.top.name}</span></h2>
        <p class="lead fade" style="--d:600ms">sent {num(d.top.count)} of them.</p>
      {/if}
    </div>
  {:else if d.kind === "peak-hour"}
    <p class="kicker label fade">Peak hour</p>
    <div class="body">
      <h2 class="display big mask" style="--chars:{chars(hourLabel(d.peak))}"><span>{hourLabel(d.peak)}</span></h2>
      <p class="lead fade" style="--d:200ms">is when you were most active.</p>
    </div>
    <div class="chart fade" style="--d:300ms">
      <Bars
        values={d.hourly}
        highlight={d.peak}
        tick={(i) => (i % 6 === 0 ? hourTick(i) : null)}
        label="Activity by hour of day"
      />
    </div>
  {:else if d.kind === "heatmap"}
    <p class="kicker label fade">Your week</p>
    <div class="body">
      <h2 class="display mid mask"><span>When you're on</span></h2>
      <p class="lead fade" style="--d:150ms">Every square is one hour of one weekday. Darker means busier.</p>
    </div>
    <div class="chart"><Heatmap grid={d.heatmap} /></div>
  {:else if d.kind === "night"}
    <p class="kicker label fade">Night owl score</p>
    <div class="body">
      <p class="display big" style="--chars:{chars(pct(d.percent))}"><Count value={d.percent} format={pct} /></p>
      <p class="lead fade" style="--d:200ms">of everything you did happened between midnight and 5 AM.</p>
      {#if d.partner}
        <p class="lead fade" style="--d:450ms">
          Your late-night person: <strong>{d.partner.name}</strong>, {num(d.partner.count)} messages after midnight.
        </p>
      {/if}
    </div>
  {:else if d.kind === "busiest-day"}
    <p class="kicker label fade">Busiest day</p>
    <div class="body">
      <h2 class="display big mask" style="--chars:{chars(dateLabel(d.day.name))}"><span>{dateLabel(d.day.name)}</span></h2>
      <p class="lead fade" style="--d:200ms">
        <strong><Count value={d.day.count} /></strong> messages, likes, comments and saves in one day.
      </p>
      <p class="lead fade" style="--d:400ms">
        Busiest month: <strong>{monthName(d.month.name)}</strong>.
      </p>
    </div>
  {:else if d.kind === "emoji"}
    <p class="kicker label fade">Top emoji</p>
    <div class="body">
      <p class="emoji anim">{d.list[0].name}</p>
      <p class="lead fade" style="--d:200ms">used <strong>{num(d.list[0].count)}</strong> times in messages you sent.</p>
    </div>
    {#if d.list.length > 1}
      <ol class="emoji-row fade" style="--d:400ms">
        {#each d.list.slice(1) as e}
          <li><span class="e">{e.name}</span><span class="label">{num(e.count)}</span></li>
        {/each}
      </ol>
    {/if}
  {:else if d.kind === "words"}
    <p class="kicker label fade">Your words</p>
    <div class="body">
      <p class="lead fade">The word you typed most</p>
      <h2 class="display name mask" style="--chars:{chars(d.list[0].name)}"><span>{d.list[0].name}</span></h2>
      <p class="lead fade" style="--d:200ms">{num(d.list[0].count)} times, out of {num(d.distinct)} different words.</p>
    </div>
    <ol class="rank fade" style="--d:400ms">
      {#each d.list.slice(1) as w, i}
        <li>
          <span class="n">{i + 2}</span><span class="who">{w.name}</span><span class="v">{num(w.count)}</span>
          <span class="meter anim" style="--w:{w.count / d.list[0].count}; --i:{i}"></span>
        </li>
      {/each}
    </ol>
  {:else if d.kind === "habits"}
    <p class="kicker label fade">How you text</p>
    <div class="grid">
      {#each d.items as h, i}
        <div class="cell fade" style="--d:{i * 150}ms">
          <p class="display stat">
            {#if h.format === "seconds"}{secondsLabel(h.value)}{:else}<Count
                value={h.value}
                delay={260 + i * 150}
                format={h.format === "percent" ? (n) => `${Math.round(n)}%` : undefined}
              />{/if}
          </p>
          <p class="lead">{h.label}</p>
        </div>
      {/each}
    </div>
  {:else if d.kind === "content"}
    {@const c = d.content}
    {@const rest = [
      { v: c.comments, l: "comments" },
      { v: c.saves, l: "posts saved" },
      { v: c.storiesPosted, l: "stories posted" },
      { v: c.posts, l: "posts" },
      { v: c.reelsPosted, l: "reels posted" },
      { v: c.storyInteractions, l: "story replies, polls and sliders" },
    ].filter((x) => x.v !== null)}
    <p class="kicker label fade">Likes and more</p>
    <div class="body">
      {#if c.likes !== null}
        <p class="display big" style="--chars:{chars(num(c.likes))}"><Count value={c.likes} /></p>
        <p class="lead fade" style="--d:200ms">posts you liked.</p>
      {/if}
    </div>
    <div class="grid small">
      {#each rest.slice(0, 4) as x, i}
        <div class="cell fade" style="--d:{300 + i * 120}ms">
          <p class="display stat"><Count value={x.v ?? 0} delay={400 + i * 120} /></p>
          <p class="lead">{x.l}</p>
        </div>
      {/each}
    </div>
  {:else if d.kind === "liked"}
    <p class="kicker label fade">Accounts you liked most</p>
    <ol class="podium">
      {#each d.list as a, i}
        <li class="mask" style="--d:{i * 120}ms">
          <span>
            <span class="display pos">{i + 1}</span>
            <span class="display acct">{a.name}</span>
            <span class="label">{num(a.count)} likes</span>
          </span>
        </li>
      {/each}
    </ol>
  {:else if d.kind === "follows"}
    {@const f = d.follows}
    {@const series = f.followedByMonth ?? f.followersByMonth ?? []}
    <p class="kicker label fade">Follows</p>
    <div class="body">
      <p class="display big" style="--chars:{chars(num(f.followed ?? f.followersGained ?? 0))}">
        <Count value={f.followed ?? f.followersGained ?? 0} />
      </p>
      <p class="lead fade" style="--d:200ms">
        {f.followed !== null ? "accounts you followed" : "new followers"}{#if f.followed !== null && f.followersGained !== null}, and {num(f.followersGained)} new followers{/if}.
      </p>
    </div>
    <div class="chart fade" style="--d:300ms">
      <Bars
        values={series.map((m) => m.count)}
        highlight={series.reduce((best, m, i, all) => (m.count > all[best].count ? i : best), 0)}
        tick={(i) => (series.length <= 12 ? monthTick(series[i].name) : null)}
        label={f.followed !== null ? "Accounts followed per month" : "New followers per month"}
      />
    </div>
  {:else if d.kind === "time"}
    {@const t = d.time}
    {@const hours = t.totalMinutes >= 120}
    <p class="kicker label fade">Time on Instagram <span class="tag">Estimate</span></p>
    <div class="body">
      <p class="lead fade">Roughly</p>
      <p class="display big" style="--chars:{chars(num(hours ? t.totalMinutes / 60 : t.totalMinutes))}">
        <Count value={hours ? Math.round(t.totalMinutes / 60) : t.totalMinutes} />
      </p>
      <h2 class="display mid mask" style="--d:150ms"><span>{hours ? "hours" : "minutes"}</span></h2>
      <p class="lead fade" style="--d:350ms">
        About {minutesLabel(t.perDayMinutes)} a day. Most in one day: {minutesLabel(t.mostInOneDay.count)} on
        {dateLabel(t.mostInOneDay.name)}. Browsing without tapping isn't counted, so the real total is higher.
      </p>
    </div>
    <button class="how label fade" style="--d:500ms" onclick={() => openHelp(true)}>How we calculated this</button>
    {#if help}
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="how-title">
        <h3 id="how-title" class="display">How we calculated this</h3>
        <p>
          Instagram's export does not include screen time, so this number is an estimate built only from timestamps
          of things you did: {t.method.counted.join(", ")}.
        </p>
        <p>
          Actions less than {t.method.gapMinutes} minutes apart are grouped into one session. Each session counts from
          its first action to its last, plus {t.method.padMinutes} minute. That gave {num(t.sessions)} sessions; the longest
          was {minutesLabel(t.longestSessionMinutes)}.
        </p>
        <p>
          Scrolling, watching and reading leave no timestamp, so time spent just browsing is missing. Your real time is
          almost certainly higher. Daily, weekly and monthly averages use the {num(t.daysCovered)} days of this range
          that your export covers.
        </p>
        <button class="label close" onclick={() => openHelp(false)}>Close</button>
      </div>
    {/if}
  {:else if d.kind === "summary"}
    <SummaryCard {wrapped} {label} {onreplay} {onexit} />
  {/if}
</section>

<style>
  .slide {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 3cqh;
    padding: calc(env(safe-area-inset-top) + 64px) 6cqw calc(env(safe-area-inset-bottom) + 5cqh);
    background: var(--bg);
    color: var(--fg);
    overflow: hidden;
  }
  .t-lime {
    --bg: var(--lime);
    --fg: var(--ink);
    --accent: var(--ink);
  }
  .t-orange {
    --bg: var(--orange);
    --fg: var(--ink);
    --accent: var(--ink);
  }
  .t-pink {
    --bg: var(--pink);
    --fg: var(--ink);
    --accent: var(--ink);
  }
  .t-blue {
    --bg: var(--blue);
    --fg: #fff;
    --accent: #fff;
  }
  .t-black {
    --bg: var(--ink);
    --fg: var(--paper);
    --accent: var(--lime);
  }

  .kicker {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .tag {
    padding: 2px 6px;
    background: var(--fg);
    color: var(--bg);
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.5cqh;
    min-height: 0;
  }
  .lead {
    font-size: clamp(0.9rem, 4.2cqw, 1.25rem);
    line-height: 1.35;
    max-width: 30ch;
  }
  .foot {
    opacity: 0.7;
  }
  .big {
    font-size: min(calc(172cqw / var(--chars)), 40cqh);
    line-height: 0.85;
  }
  .t-black .big {
    color: var(--accent);
  }
  .name {
    font-size: min(calc(150cqw / var(--chars)), 19cqh);
    line-height: 1.05;
    overflow-wrap: anywhere;
  }
  .name.small {
    font-size: min(calc(130cqw / var(--chars)), 12cqh);
  }
  .mid {
    font-size: min(15cqw, 10cqh);
  }

  .split {
    display: flex;
    height: 56px;
    gap: 4px;
  }
  .part {
    display: flex;
    align-items: flex-end;
    padding: 6px 8px;
    min-width: 0;
    background: var(--fg);
    color: var(--bg);
    transform-origin: left;
    animation: grow-x 900ms var(--ease-out) both;
    animation-delay: calc(var(--wipe-ms) * 0.55 + 500ms);
  }
  .part.ghost {
    background: transparent;
    color: var(--fg);
    border: 2px solid var(--fg);
  }
  .part .label {
    white-space: nowrap;
    overflow: hidden;
  }

  .rank {
    list-style: none;
    display: grid;
    gap: 10px;
  }
  .rank li {
    display: grid;
    grid-template-columns: 1.6em 1fr auto;
    gap: 0 10px;
    align-items: baseline;
    font-size: clamp(0.85rem, 3.8cqw, 1.05rem);
  }
  .rank .n {
    font-weight: 700;
  }
  .rank .who {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rank .meter {
    grid-column: 2 / -1;
    height: 6px;
    background: currentColor;
    transform-origin: left;
    transform: scaleX(var(--w));
    animation: grow-x 800ms var(--ease-out) both;
    animation-delay: calc(var(--wipe-ms) * 0.55 + 500ms + var(--i) * 80ms);
  }

  .quotes {
    justify-content: space-evenly;
  }
  figure {
    display: grid;
    gap: 8px;
  }
  figcaption {
    color: var(--accent);
  }
  blockquote {
    font-family: var(--display);
    font-size: min(9cqw, 6cqh);
    line-height: 1.05;
    text-transform: uppercase;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .to {
    opacity: 0.75;
  }

  .chart {
    padding-bottom: 2cqh;
  }

  .emoji {
    font-size: min(42cqw, 28cqh);
    line-height: 1.2;
    animation: pop 700ms var(--ease-out) both;
    animation-delay: calc(var(--wipe-ms) * 0.55);
  }
  .emoji-row {
    list-style: none;
    display: flex;
    justify-content: space-between;
    border-top: 2px solid currentColor;
    padding-top: 2cqh;
  }
  .emoji-row li {
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  .emoji-row .e {
    font-size: min(12cqw, 8cqh);
    line-height: 1;
  }

  .grid {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: center;
    gap: 4cqh 5cqw;
  }
  .grid.small {
    flex: 0;
  }
  .cell {
    border-top: 3px solid currentColor;
    padding-top: 1.5cqh;
    min-width: 0;
  }
  .stat {
    font-size: min(14cqw, 9cqh);
    line-height: 0.95;
  }
  .grid.small .stat {
    font-size: min(11cqw, 7cqh);
  }

  .podium {
    flex: 1;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2.4cqh;
  }
  .podium li > span {
    display: grid;
    grid-template-columns: min(14cqw, 8cqh) 1fr;
    column-gap: 4cqw;
    align-items: end;
  }
  .podium .pos {
    font-size: min(16cqw, 9cqh);
    grid-row: span 2;
    color: var(--fg);
    opacity: 0.35;
  }
  .podium .acct {
    font-size: min(10cqw, 6cqh);
    line-height: 1.15;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-transform: none;
  }

  .how {
    align-self: flex-start;
    min-height: 44px;
    padding: 10px 14px;
    background: var(--fg);
    color: var(--bg);
    border: 0;
  }
  .sheet {
    position: absolute;
    inset: auto 0 0 0;
    max-height: 85%;
    overflow-y: auto;
    padding: 28px 6cqw calc(env(safe-area-inset-bottom) + 24px);
    background: var(--ink);
    color: var(--paper);
    border-top: 4px solid var(--lime);
    display: grid;
    gap: 14px;
    font-size: 0.9rem;
    z-index: 5;
    animation: fade-up 300ms var(--ease-out) both;
  }
  .sheet h3 {
    font-size: 2rem;
  }
  .close {
    justify-self: start;
    min-height: 44px;
    padding: 10px 16px;
    background: var(--lime);
    color: var(--ink);
    border: 0;
  }
</style>
