# Contributing to Instrument Live Card

Thanks for helping. A bug report with a screenshot and the card's YAML is the most
useful thing you can send. Questions and dashboard showcases go in
[Discussions](https://github.com/markmalek/instrument-live-card/discussions), and
security problems go in a
[private report](https://github.com/markmalek/instrument-live-card/security/advisories/new)
(see [SECURITY.md](SECURITY.md)). Everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md).

## Set up

Needs Node 22.13 or later.

```bash
npm install
npm run check     # lint, typecheck, tests with coverage, and the build
```

`npm run build` writes the card to `dist/instrument-live-card.js`. That folder is not
in git: the release workflow builds the file and attaches it to each release.

## How the card is made

The card is plain TypeScript with no framework and no runtime dependency. It builds its
few elements once and then changes only what moves: a picture's address, the button's
words, and a `data-phase` attribute on the host that the stylesheet reads. Keep it that
way: a change that adds a framework or a dependency will not be merged.

The card does not open a stream itself. It puts Home Assistant's own stream player
(`ha-camera-stream`) in its frame and waits for a first frame before it fades the
picture out. That element is not part of Home Assistant's documented card API, so
`src/card/stream.ts` is the one place that knows its name and its properties.

| File | What it holds |
| --- | --- |
| `src/index.ts` | What the bundle starts from |
| `src/card/element.ts` | The custom element: config, `hass`, the shadow root, the button, taps, the overlays |
| `src/card/config.ts` | The YAML's shape, defaults and checks |
| `src/card/editor.ts` | The visual editor's form |
| `src/card/phase.ts` | What the card is showing (picture, connecting, live) and what moves it on |
| `src/card/picture.ts` | Which picture shows while the feed is off |
| `src/card/swap.ts` | One picture fading in over another |
| `src/card/stream.ts` | Home Assistant's stream player, and how the card knows it plays |
| `src/card/overlay.ts` | The arithmetic of an overlay: where the picture sits, and the warp onto four corners |
| `src/card/styles.ts` | The color variables and the card's CSS |
| `src/shared/` | Files every Instrument card uses. **Copies: do not edit them here** |
| `test/repo.test.ts` | Checks on the repository itself: the README, the changelog, the shared files |

### The shared files

`src/shared/` holds copies of files that live in
[instrument-card-template](https://github.com/markmalek/instrument-card-template), so
every Instrument card handles themes and redraws the same way. A test fails when a copy
no longer matches `src/shared/shared.lock.json`. To change one, open the pull request
on the template; `npm run sync:shared` then brings the change here.

### Rules for the stylesheet

- No color is written into a rule. Every color is a `--live-*` variable that reads an
  `--instrument-*` variable, then a Home Assistant theme variable, then a built-in
  default (`THEMED` and `BUILT_IN` in `styles.ts`). What floats on the picture or the
  feed has no theme variable to read: those colors are `ON_PICTURE`.
- Text sizes, spacing, corners and fonts read Home Assistant's tokens through the
  helpers at the top of `styles.ts`. Numbers inside a drawing are its geometry and stay.
- Nothing may depend on hover. A `:hover` rule is fine when the same part also has a
  pressed and a focused state, sits inside `@media (hover: hover)` and only decorates.
  Anything that can be tapped is a button the keyboard reaches, and takes a press on at
  least 44 pixels each way.
- Left and right are written as logical properties (`inset-inline-end`,
  `text-align: start`), so the card reads right to left too.
- No string from a config or from Home Assistant becomes HTML: text goes in as
  `textContent`, and an address goes into an `img` or, for a mask, into a CSS `url("")`
  that `parseConfig` has checked.

Tests in `src/card/styles.test.ts` hold the first four.

## Try a change

### In Home Assistant's demo, with no Home Assistant

```bash
npm run demo      # builds the card and serves http://localhost:5174
```

The page runs the card inside Home Assistant's own demo, on a made-up home, with a
light and dark switch and buttons for the time of day, the lights and a TV. The demo has
no camera: on that page only, the pool's picture, drifting under a clock, stands in for
Home Assistant's stream player. Opening an entity's dialog does nothing there. The
pictures in `demo/pictures/` are illustrations of the author's own pool and game room,
and the two covers are made up.

### In a local Home Assistant

With Docker, start a throwaway Home Assistant whose config folder is `./ha`:

```bash
mkdir -p ha/www
docker run --rm -p 8123:8123 -v "$PWD/ha":/config ghcr.io/home-assistant/home-assistant:stable
```

Open `http://localhost:8123`, create a user, then:

1. `npm run build && cp dist/instrument-live-card.js ha/www/`
2. Add a dashboard resource (Settings → Dashboards → ⋮ → Resources) with the URL
   `/local/instrument-live-card.js` and the type **JavaScript module**.
3. Add the card to a dashboard. A **Dropdown** helper makes states for `state_image`,
   and a camera from any integration gives a feed. Check a change to the feed against
   a real camera: the demo page cannot show one.

After each build, copy the file again and reload the tab with the cache off. Check a
visual change in a sections view and a masonry view, in light and dark, under the
default theme and at least one community theme, and at a phone's width.

`ha/` is not in git.

## Tests and coverage

```bash
npm test          # the tests
npm run coverage  # the tests, failing below the thresholds
```

The tests run with Node's own test runner; the element's tests use jsdom. `npm run
coverage` fails when coverage of `src/` drops below the thresholds in `package.json`.
Add a test with new behavior, and raise a threshold when coverage rises well above it;
do not lower one to make a change pass.

jsdom has no layout, so nothing here tests how the card looks. Look at it, as above.

## Pull requests

Changes reach `main` only through a pull request, and CI and the HACS check have to
pass before it can merge. Pull requests are squash-merged, so the title becomes the
commit message: write it as a short command, such as "Bring the picture back when the camera drops out".

- Keep one change per pull request.
- Include before and after screenshots, in dark and light mode, for anything visual.
  Hide anything private in them.
- Add a line to `CHANGELOG.md` under **Unreleased**.
- A new or changed option goes in the README and, where it fits, in the visual editor.

## Releases

Only the maintainer releases. Versions follow [semantic versioning](https://semver.org):
a fix is a patch, a new option is a minor, and a change that breaks an existing config
is a major, with the change and what to do about it at the top of its changelog entry.

1. A pull request sets the new version in `package.json` (`npm version <x.y.z>
   --no-git-tag-version`) and renames the changelog's **Unreleased** heading to it,
   leaving a new empty **Unreleased** above. A test fails if the two disagree.
2. After it merges, the maintainer publishes a GitHub release with the tag `v<x.y.z>`
   and that changelog entry as its notes.
3. The release workflow checks the tag against `package.json`, runs every check, builds
   the card and attaches `instrument-live-card.js` to the release.
4. The Marketplace and HACS offer the release to people who have the card installed.
   The catalog is rebuilt every few hours, so it can take that long to show up.

A release that needs a newer Home Assistant sets `homeassistant` in `hacs.json` in the
same pull request, so it is not offered to people on an older version.
