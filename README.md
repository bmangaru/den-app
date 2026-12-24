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
- `src/hueLink.tsx`: talks to the Hue Bridge (Play). Its key stays in each device's Keychain.
- `src/charging.ts`, `src/learn.ts`, `src/color.ts`, `src/hue.ts`, `src/layout.ts`, `src/keys.ts`: the rules, with tests in `tests/` (`npm test`).
- `modules/den-home`: the Swift side (Apple Home, battery, iCloud, notifications, Hue Bridge requests).
- `targets/den-widget`: the widget and the Control Center button.

## Good to know

- Off timers are saved in Apple Home as "Den …" and run by the home hub (Apple TV). Den removes them when they're done.
- Den always writes every layout setting, even an empty one, and keeps settings it doesn't know. That's how an older Den can't erase
  what a newer one added (`readLayout` and `healLayout`). So never leave a setting out: save `null` or an empty list.
- Apple gives the same light a different id on each device, so the shared layout uses room and name instead.
- Play saves one scene, "Den Play", on the Hue Bridge, in the room or zone that holds exactly those lights.
- This repo is public: no keys, tokens or signing files.
