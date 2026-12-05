<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Marquee from "../components/Marquee.svelte";
  import Echo from "../components/Echo.svelte";

  let {
    owner,
    label,
    days,
    photo = null,
  }: { owner: string | null; label: string; days: number; photo?: string | null } = $props();
  const chars = $derived(Math.max(4, [...label].length));
</script>

<Shape kind="flower" x={94} y={30} size={70} spin={50} />
<Shape kind="blob" x={4} y={80} size={66} color="var(--pop2)" float delay={120} />
<Shape kind="ring" x={88} y={70} size={24} color="var(--pop)" delay={220} />

<div class="content wrap">
  <p class="fade"><span class="tape label">instawrapped</span></p>
  {#if photo}
    <!-- Your own profile photo from the export, in the flow so it never covers text. -->
    <div class="avatar pop" style="--d:60ms">
      <img src={photo} alt={owner ? `${owner}'s profile photo` : "Your profile photo"} />
    </div>
  {/if}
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
  .avatar {
    width: min(34cqw, 19cqh);
    aspect-ratio: 1;
    border-radius: 50%;
    padding: 1.2cqw;
    background: var(--pop);
    rotate: -6deg;
    box-shadow: 1.6cqw 1.6cqw 0 var(--pop2);
  }
  .avatar img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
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
