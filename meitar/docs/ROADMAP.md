# Roadmap

Nothing here is presented as available in the app.

| Next | Needs |
|---|---|
| Measure meal-photo accuracy with weighed plates (`scripts/eval-meals.mjs`) | A vision API key and about 40 weighed, consented photos |
| Real-device round on iPhone: install, push, HEIC, keyboard, timer after lock | A physical iPhone and the public address |
| Apple Health import (sleep, weight, steps, workouts) | Native app with HealthKit; per-type permission; source id on each record to prevent duplicates |
| Apple Watch set logging, Live Activity for rest | Native app |
| Import from wearables | Vendor APIs and accounts; the same source-id rule |
| Technique video review | Separate consent, storage and an accuracy study first |

**Path to native:** keep `src/shared` as is, wrap or rebuild the UI, sync through the same API.
