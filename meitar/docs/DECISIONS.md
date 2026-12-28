# Decisions

**1. Installable web app, not native.** The project had no existing app to extend.

| | PWA + Cloudflare (chosen) | Expo / React Native | PWA + Supabase |
|---|---|---|---|
| Cost to share with friends | Free tier | Apple Developer Program, yearly fee | Free tier; free projects pause when idle |
| Install | Link → Add to Home Screen | TestFlight / App Store review | Same as chosen |
| Offline | Full, in our code | Full, in our code | Our code + their auth client |
| Apple Health, Watch, Live Activities, reliable background timers | No | Yes | No |
| Upkeep | One codebase, one deploy | Builds, signing, store rules | Two vendors' rules, SQL policies |

The rules engine and data model are plain TypeScript with no browser dependency, so a native client can reuse them.

**2. Local-first records with last-writer-wins plus kept conflicts.** Logging must never wait for a gym's network. Two devices editing the same thing is rare; when it happens both versions are kept and the person chooses. A CRDT would add weight without helping whole-record edits.

**3. Deterministic code decides, the model talks.** Load, rest, volume and calorie maths are tested functions. The AI reads tool results and explains; it cannot write a number the tools did not return.

**4. Parser before AI in the coach.** Set logging in words is instant, free, private and offline. AI is used only for what the parser cannot answer, with consent.

**5. Vision identifies, databases calculate.** A meal photo yields foods, preparation and a portion range. Nutrients come from the label or a food table. Details: `MEAL_EVAL.md`.

**6. Passwords are stretched on the device.** The free Worker tier has too little CPU time for a strong server hash. The server stores a keyed hash of an already stretched value. Details: `ARCHITECTURE.md`.

**7. Machine is part of an exercise's history.** The same number on another stack is not the same load, so histories never mix.

**8. Volume is shown as direct and indirect.** A single blended number hides an assumption.

**9. A 3D opening page, a flat app.** The opening page may impress; the app must be quick with one hand. Three.js, GSAP and Lenis are therefore loaded only on the opening page. Three.js and Lenis are MIT; GSAP uses its own no-charge licence, which allows commercial use but is not open source. Notices ship in `public/licenses.txt`.

**10. Own movement drawings.** Free picture sets have unclear or restricted rights (`RESEARCH.md`), and a missing demonstration leaves beginners stuck. One jointed figure in code covers every exercise, works offline and matches the design. The price: it is schematic, and says so.

**11. Own charts.** See the comparison in `RESEARCH.md` section 7. Gaps, estimated points, right-to-left dates and text summaries mattered more than a wide choice of chart types.

**Not asked at the start:** meal times and usual sleep. The app takes them from what is logged, and no rule needs a stated value; asking would only lengthen onboarding.

**12. Personal history enters through a private file.** Only a signed-in admin can import it, after a preview, and repeating it adds nothing. It is never part of the code or of what friends receive.

**13. No token-saving hooks in the project.** `rtk` and `context-mode` were read, not run (`RESEARCH.md` section 8). Their useful habits are in `CLAUDE.md`.

**14. New studies are shown, not applied.** A live search answers what the library does not cover, but nobody has graded its results. So it stays apart, quotes the authors, and cannot change a program. The price: a truly new finding helps only after a person reviews it.

**15. A weak point outranks a second exercise for another muscle.** In short sessions the chosen priority used to fall off the end of the list. It now replaces work for a muscle that another exercise of the week already covers. The session does not get longer.
