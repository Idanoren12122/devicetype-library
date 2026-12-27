# Design system

**Idea.** *Meitar* is Hebrew for a string. The one signature element is a string that tightens as rest runs out, and a strand whose beads are the exercises of the workout. Everything else stays quiet.

**Principles.** One primary action per screen. Numbers are the heroes. Content sits on plain surfaces; translucent material is for navigation only. Motion explains a change and is never waited for. Original look, informed by Apple's HIG; no copied assets.

| Token | Use |
|---|---|
| `--accent` ultramarine | The only accent: primary action, selection, the string |
| `--ink`, `--ink-2`, `--ink-3` | Text by importance, all ≥ 4.5:1 on `--bg` and `--surface` |
| `--good`, `--warn`, `--bad` | State only, always with words or an icon |
| `--s1..3` | Chart series, checked for colour-vision deficiency in both modes |
| `--r-s/m/l`, `--gap`, `--pad` | 10/16/24 radius, 12 gap, 20 page padding |

- **Type:** system font. Digits in the rounded system face, tabular. Root size follows the iPhone text-size setting.
- **Layout:** one column to 560 px; from 900 px the tab bar becomes a side bar. Designed for 390 px, must work at 320 px.
- **RTL:** logical properties only. Numbers, units and Latin names are isolated (`<Num>`, `<bdi>`). Directional icons mirror; plus and minus do not.
- **Touch:** targets ≥ 44 px, inputs ≥ 16 px (no iOS zoom), main actions in the lower half.
- **Components:** `ui/kit.tsx` (Page, Section, Sheet, Confirm, Stepper, Seg, Chip, Toggle, Field, toast with undo) and `ui/charts.tsx` (line, bars, body map; each with a text summary).
- **Uncertain data:** hollow points in charts, `*` in tables, the word "estimated" near the number.
- **States:** every screen has designed empty, loading, offline, denied and error states that say what can be done next.
- **Voice:** short, everyday, gender-neutral Hebrew in the infinitive. No praise that was not earned, no guilt.
