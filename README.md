# Den

Brian's smart home app, the third in the suite after Commute and Lift. It controls the lights and
outlets in Apple Home, turns chargers off on time, and runs a sleep routine.

## Updating

- **Quick update** (app code only): `npx eas-cli@latest update --channel production --environment production --message "Round N"`
- **Full build** (Swift, a new package, app.json, icons): GitHub › Actions › "iOS build → TestFlight" › Run workflow.
  Raise `version` in app.json first.

## Where things are

- `App.tsx`: pages and sheets. New pages go here.
- `src/den.tsx`: everything that talks to Apple Home, and what's charging.
- `src/charging.ts`, `src/learn.ts`, `src/color.ts`, `src/layout.ts`, `src/keys.ts`, `src/shared.ts`: the rules, with tests in `tests/` (`npm test`).
- `modules/den-home`: the Swift side (Apple Home, battery, iCloud, notifications, Lock Screen cards, and the Lights widget's buttons).
- `targets/den-widget`: the Charge and Lights widgets, the Lock Screen card and the Control Center button. `_shared` is built into the app too.

## Good to know

- Off timers are saved in Apple Home as "Den …" and run by the home hub (Apple TV). Den removes them when they're done.
- Den always writes every layout setting, even an empty one, and keeps settings it doesn't know. That's how an older Den can't erase
  what a newer one added (`readLayout` and `healLayout`). So never leave a setting out: save `null` or an empty list.
- An iPhone or iPad charging on your automation has no timer in Apple Home, so each device puts its own charge in iCloud (`src/shared.ts`).
- Apple gives the same light a different id on each device, so the shared layout uses room and name instead.
- Apple only lets the app itself use Apple Home, and not always in the background. So the Lights widget's buttons run inside Den,
  and bring it to the front only when Apple Home refuses. The widget shows what Den last saw: it can't look for itself.
- `ChargeActivityAttributes` is written twice, in the module and in `_shared`. Keep them the same; a test checks.
- This repo is public: no keys, tokens or signing files.
