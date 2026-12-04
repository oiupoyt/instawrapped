# instawrapped design direction: "Sticker Collage"

Reading this as: a personal year-in-review story for the account owner, in a loud sticker-collage
language that takes its cues from Spotify Wrapped, dial **ENERGY 3 / RHYTHM 3 / MOTION 3**.

Reference, not copy: no Spotify logo, fonts, green, or artwork. The borrowed ideas are the
storytelling beats (tease, then reveal; top-5 cards; a derived personality; a share card with
colour variants) and the collage vocabulary (duotone colour fields, big geometric shapes, stickers,
marquee strips, stacked kinetic type, grain).

## Type
- **Bricolage Grotesque** (variable, weight 200-800, width 75-100%): the display voice. It goes from
  condensed and heavy (numbers that fill the screen) to wide and loose (names), so one family
  carries all the kinetic type. Its slightly odd letterforms keep it from reading as a default grotesk.
- **Space Mono**: captions, labels, tape strips, the data underneath the shout. Required by the brief.

## Colour
Each slide is a duotone pair: a saturated field plus a contrasting "pop" for shapes, with ink
(`#121212`) or cream (`#fff4e0`) text chosen for contrast against the field. One pair per slide, never
two adjacent slides with the same field, so every tap reads as a new scene.

| Theme  | Field     | Text  | Pop       | Pop 2     |
|--------|-----------|-------|-----------|-----------|
| pink   | `#ff4fa3` | ink   | `#c8ff3d` | `#3d2bff` |
| blue   | `#3d2bff` | cream | `#ff8a1f` | `#ff9fd6` |
| lime   | `#c8ff3d` | ink   | `#7a2bff` | `#ff4fa3` |
| orange | `#ff7a1a` | ink   | `#8fd9ff` | `#3d2bff` |
| violet | `#7a2bff` | cream | `#ff9fd6` | `#c8ff3d` |
| night  | `#121212` | cream | `#c8ff3d` | `#ff4fa3` |
| cream  | `#fff4e0` | ink   | `#ff3b30` | `#3d2bff` |
| sky    | `#8fd9ff` | ink   | `#ff3b30` | `#ffe14d` |

Contrast rule: text never relies on a shape behind it. Shapes sit at the edges; small text lines that
might cross one are set on **tape** (an ink or cream strip behind the text), which also is the
identity motif.

## Motifs (one reason each)
- **Tape strips** behind captions: guarantees contrast on any field and reads as hand-labelled.
- **Stacked echo type** (outlined copies behind a big number): makes a single number feel loud without
  adding a second colour.
- **Stickers** (rotating burst badges with text on a circle): mark status that matters, such as
  "Estimate" on the time slide.
- **Marquee strips**: carry the section name across the slide and keep the frame moving while you read.
- **Monograms** (first letter in a circle) instead of photos: the export has no pictures of your friends,
  and inventing faces would be dishonest.
- **Grain**: a single static noise layer, so flat colour fields look printed rather than rendered.

## Motion (what each move is for)
- **Burst transition**: the next slide's colour grows from where you tapped. It ties the cut to your
  finger and is pure `transform`, so it stays on the compositor.
- **Tease, then reveal** on three slides (your #1, top emoji, time spent): a one-line question holds for
  about 1.4 s before the answer lands. That pause is the whole Wrapped trick.
- **Entrance choreography**: shapes scale in first, then type, then numbers count up. Order follows
  reading order.
- **Idle drift**: shapes rotate or float slowly so a paused slide still feels alive.
- Reduced motion: no burst, no tease, no drift, no count-up. Values appear immediately.
- Budget: transform and opacity only; at most four moving shapes per slide; no blur, no blend modes.
