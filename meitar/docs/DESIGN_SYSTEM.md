# Design system

**Name.** The app is shown as *Form* since 2026-12-28. The folder, storage and protocol names keep `meitar`, so existing data stays readable.

**Idea.** *Meitar*, the first name, is Hebrew for a string. One wound copper string leads everything: in 3D on the opening page, as the strand whose beads are the exercises of a workout, as the line that tightens while rest runs out. Everything else stays quiet.

**Principles.** One idea and one primary action per screen. Huge headings beside small text, and empty space instead of boxes. Numbers are the heroes. Motion explains a change and is never waited for. Original look; no copied assets.

| Token | Dark (default) | Sand | Use |
|---|---|---|---|
| `--bg` | `#160e0b` | `#e8ddcb` | Warm dark brown or sand, never pure black, grey or white |
| `--surface`, `--surface-2` | `#231814`, `#32241d` | `#f4ecdf` | Only where something is pressed or entered |
| `--accent` | `#d58a62` | `#863f1e` | Copper, the only accent: primary action, selection, the string |
| `--ink`, `--ink-2`, `--ink-3` | | | Text by importance, all ≥ 4.5:1 on every surface |
| `--good`, `--warn`, `--bad` | | | State only, always with words or an icon |
| `--s1..3` | | | Chart series, checked for colour-vision deficiency in both themes |

- **Type:** Karantina Bold (self-hosted, SIL OFL 1.1) only where the app speaks as a brand: the opening page, onboarding steps and the workout name on the home screen. Headings on working screens, text and **all digits** use the system face: Karantina's 8, 0 and 6 look alike at arm's length, and a misread load is a real problem. Root size follows the iPhone text-size setting.
- **Structure:** hairlines and space separate content; a filled card means it can be tapped or edited.
- **Layout:** one column to 560 px; from 900 px the tab bar becomes a side bar. Designed for 390 px, must work at 320 px.
- **RTL:** logical properties only. Numbers, units and Latin names are isolated (`<Num>`, `<bdi>`). Directional icons mirror; plus and minus do not.
- **Touch:** targets ≥ 44 px, inputs ≥ 16 px (no iOS zoom), main actions in the lower half.
- **Components:** `ui/kit.tsx` (Page, Section, Sheet, Confirm, Stepper, Seg, Chip, Toggle, Field, StringLine, toast with undo), `ui/charts.tsx` (line, bars, body map) and `screens/progress/charts.tsx` (time charts with gaps); each chart has a text summary.
- **Uncertain data:** hollow points in charts, `*` in tables, `≥` for partly known totals, the word "estimated" near the number.
- **States:** every screen has designed empty, loading, offline, denied and error states that say what can be done next.
- **Voice:** short, everyday, gender-neutral Hebrew in the infinitive. No praise that was not earned, no guilt, no invented users or results.

## Opening page (`src/app/intro/`)

Seven scenes, one idea and one effect each, texts approved by the owner on 2026-12-28. The same string changes shape between them while the text holds still. `string3d.ts` draws it (Three.js, procedural, no model file), `stage.ts` ties it to scrolling (Lenis feeding GSAP ScrollTrigger) and holds one pose per scene for phone, wide screen and a phone on its side.

| Scene | Effect |
|---|---|
| 1 Opening | Warm light with fine copper dust; a tap plucks the string |
| 2 More? | One number fills the screen; the string tightens with the scroll |
| 3 Rest | One long ring that dies away; the letters swing with it |
| 4 Food | Beads arrive one by one |
| 5 Gallery | Sideways: by wheel on a computer, by swipe on a phone |
| 6 Stays with you | Close-up of the winding, light and dust again |
| 7 Goal | The string is a level line; one action below it |

- The letter swing is our own code. React Bits was considered and not copied: its licence forbids redistributing components, and this repository is public. 21st.dev and Spline are not used.
- The giant number uses the headline face's digits; loads and all other digits never do.
- It is a separate file of about 190 KB compressed, loaded only on this page and never cached for offline use. The app itself does not contain it.
- Frames are drawn only while something changes; drifting dust alone runs at about 20 frames a second on phones. Phones get fewer segments, a lower pixel ratio and native touch scrolling; only wheel scrolling is smoothed.
- Reduced motion, data saver, no WebGL 2 or a lost graphics context: the same page with still pictures.
- Pictures in `public/intro` come from the running app with invented data, and the page says so. Rebuild them after a visual change: see `scripts/shots.config.ts`.
