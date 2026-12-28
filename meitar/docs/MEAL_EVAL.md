# Meal photos: accuracy and choice of provider

## Accuracy: not measured

As of **2026-12-27 no real photo has been read**. There is no provider key in the development environment and there are no weighed meals. The app therefore states no accuracy, shows no confidence percentage, and always asks for a review before anything reaches the diary. What is tested is the code around the model: consent, metadata removal, matching, arithmetic, corrections and saving, with an invented reading.

What a photo cannot show stays open whatever the provider: oil inside the food, the fat percentage of milk or meat, sugar in a drink, and what lies under the top layer. The range on the result screen covers the stated amounts and unknown oil. It does not cover a food that was recognised wrongly.

## Measuring

`scripts/eval-meals.mjs` compares readings with weighed meals. Its arithmetic is tested on invented numbers (`tests/unit/scan.test.ts`), and the script itself was run against a local stand-in for the server.

1. Make a folder **outside the repository**. The photos are private.
2. Weigh every food separately, before plating, in the state in which it is eaten. Weigh added oil. Photograph from about 45 degrees; add a second angle when food is stacked.
3. `meals.csv`, one row per weighed food. `kcal` and `protein` are for that amount, not per 100 g, from a label or a database, decided before looking at a reading:

   ```csv
   dish,photo,photo2,split,hint,item,grams,kcal,protein
   d1,d1.jpg,,dev,,cooked white rice,180,232,4.9
   d1,d1.jpg,,dev,,grilled chicken breast,150,240,46
   ```
4. Leave `split` empty and about a third of the dishes is held back as `test`, by dish name. Tune prompts and matching on `dev` only. Quote `test` only.
5. Approve some of the same photos in the app the way you normally would and note the approved totals in `confirmed.csv`: `dish,kcal,protein,edits`. That gives the figure after confirmation and how often a correction was needed.
6. Run it. Without `--send` nothing leaves the computer. With `--send`, each photo goes to the server and on to the AI provider, and costs money. Readings are saved, so a report can be repeated for free.

   ```bash
   MEITAR_URL=https://… MEITAR_COOKIE='__Host-meitar=…' node scripts/eval-meals.mjs ~/meals --send --run opus
   node scripts/eval-meals.mjs ~/meals --split test --run opus
   ```

| Reported | Meaning |
|---|---|
| MAE, median, bias, relative | Error of energy and protein per dish. Bias above 0 = the estimate is too high |
| Before / after | The first reading, and what the person approved. "Same dishes" compares both on the same dishes |
| Incomplete | The reading needed an amount or food values before it had a total. Not part of the error, so always quote it next to it |
| Inside range | How often the weighed energy lies inside the range shown |
| Portion, matched, missed, extra | Amount error of foods paired by name, and foods without a pair |
| Dishes corrected, time, cost | From `confirmed.csv`, the request time, and the server's own spending estimate |

Fewer than 30 test dishes is a rough look, not a result. A set from one kitchen says little about restaurants. Before changing `SCAN_MODEL`, run both models on the same dishes under two `--run` names.

## Candidates

Read on **2026-12-27**. Nobody here holds an account with LogMeal or Passio, so nothing below was tried. "Not verified" means the page did not say, or could not be opened.

| Candidate | What it does | Price | Licence, privacy | Verdict |
|---|---|---|---|---|
| Claude vision through our own server | Names foods, states an amount range in g or ml, lists what it cannot see; Hebrew and English; one or two photos; labels too | [Per token](https://platform.claude.com/docs/en/about-claude/pricing); about $0.04 a photo with Opus 5.6 by the estimate in [COSTS.md](COSTS.md) | Commercial API. The photo passes through the server's memory only. The provider [deletes API inputs and outputs within 30 days, with exceptions such as flagged content](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) (read as a search summary) and [does not train on uploaded images](https://platform.claude.com/docs/en/build-with-claude/vision). The same page warns that counting many small objects and locating things in the picture are approximate | **Chosen** |
| [LogMeal](https://docs.logmeal.com/docs/guides-features-quantity-estimation) | Dish recognition. The quantity guide describes an image *sequence* around the meal, RGB or RGB plus depth, and recommends its depth SDK for best accuracy. Quantity from a single photo: not verified; the [pricing page](https://logmeal.com/api/pricing/) says recognition includes portion estimation | Trial of at most 30 days or 200 queries. Paid prices not shown on the page we read | Commercial. Photo retention and Hebrew: not verified | Not chosen: unknown price and retention, and best results need a capture a web app cannot offer |
| [Passio](https://www.passio.ai/photo-logging) | One route for plate, package, barcode and label; "portions are estimates that the member can adjust" | [Pricing](https://www.passio.ai/pricing): $99 a month with 1M tokens, $599 with 5M, $2,999 with 100M | Commercial key. Its [FAQ](https://passio.gitbook.io/nutrition-ai/fundamentals/nutrition-ai-developer-faq) says photos go to its servers and are not stored. Hebrew and portion accuracy: not verified | Not chosen: a fixed $99 a month for a handful of users |
| [FoodSAM](https://github.com/jamesjg/FoodSAM) | Research code that outlines food regions. A mask is not a weight | Free code; needs its own machine to run on | Apache 2.0 | Not used: cannot run in a Worker, and does not answer "how much" |
| [Nutrition5k](https://github.com/google-research-datasets/Nutrition5k) | About 5,000 weighed plates with video and overhead depth images. Useful as a test set | Free | CC BY 4.0. Its authors say it comes from a few cafeterias in California and does not cover all cuisines | Possible extra test set. Its fixed camera and plates differ from a phone at an Israeli table, so it cannot replace own weighed meals. Not downloaded |
| [nutritional-specialist](https://github.com/ailabs-393/ai-labs-claude-skills) | A Claude skill that asks for preferences and allergies, stores them, and gives meal advice. No image recognition, no nutrient data | Free | MIT. Keeps health details in a local file | Not used: does not solve this, and stores data we do not ask for |
| [USDA MCP](https://github.com/seraphinerenard/usda-fdc-mcp) | Four tools over FoodData Central, for an assistant rather than an app | Free; needs a USDA key | Licence file not verified (request refused) | Not used: the server calls the same USDA API directly |
| [Open Food Facts MCP](https://github.com/AiAgentKarl/openfoodfacts-mcp-server) | Product lookup for an assistant | Free, no key | Code MIT by its readme, data ODbL | Not used: the server calls the same API directly |

The MCP servers were read, not installed or run.

## Decision

- **Division of work.** The model names the food, its preparation and an amount range. The Israeli Ministry of Health table, saved foods, Open Food Facts and USDA give the nutrition values. The model's own values per 100 g are used only when no row fits, and are marked as an estimate.
- **Provider.** Claude vision, called from our server. It reads Hebrew labels and mixed plates through one call, has no monthly minimum, and the key and the budget stay on the server.
- **Fallback.** There is no second AI provider. Without a key, network, consent or budget, everything still works by search, barcode, a label typed by hand, free text read on the device, recent foods and recipes. A photo can wait on the device.
- **Reconsider** when the measured result on `test` is not good enough, or when the number of users makes a fixed monthly price cheaper.
