# Den

Brian's smart home app, the third in the suite after Commute and Lift. It controls the lights and
outlets in Apple Home, turns chargers off on time, and runs a sleep routine.

## Updating

- **Quick update** (app code only): `npx eas-cli@latest update --channel production --message "Round N"`
- **Full build** (Swift, a new package, app.json, icons): GitHub › Actions › "iOS build → TestFlight" › Run workflow.
  Raise `version` in app.json first.

## Where things are

- `App.tsx`: pages and sheets. New pages go here.
- `src/den.tsx`: everything that talks to Apple Home, and what's charging.
- `src/charging.ts`, `src/layout.ts`, `src/keys.ts`: the rules, with tests in `tests/` (`npm test`).
- `modules/den-home`: the Swift side (Apple Home, battery, iCloud, notifications, AirPods test).
- `targets/den-widget`: the widget and the Control Center button.

## Good to know

- Off timers are saved in Apple Home as "Den …" and run by the home hub (Apple TV). Den removes them when they're done.
- Apple gives the same light a different id on each device, so the shared layout uses room and name instead.
- This repo is public: no keys, tokens or signing files.
