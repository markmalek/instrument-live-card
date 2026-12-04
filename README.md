# Instrument Live Card

A Home Assistant dashboard card that shows a picture, and swaps it for a camera's live
feed when you press the **Live** button in its corner. The feed plays in the same
frame, so nothing on the dashboard moves. Press the button again to go back to the
picture. Without a camera it is a picture card whose picture follows an entity's state
and fades when it changes.

- A picture first: a drawing or a photo of the place, the camera's latest still, or a
  different picture for each state of an entity (day and night, lights on and off).
- The live feed only when you ask for it, with no blank frame while it starts. It stops
  by itself after a while, and at once when the tab is hidden.
- Overlays: an entity's picture drawn inside four corners of the card's picture, in
  perspective. A media player's cover art on the TV in a drawing of the room, for one.
- A camera with no reading says so, in gray.
- Sits in the same frame as the built-in cards, under any theme, in light and dark.
- A visual editor, so you can set it up without YAML.
- One JavaScript file with no dependencies. It plays the feed with Home Assistant's own
  stream player and makes no network request of its own.

[![Open your Home Assistant instance and open this repository inside the Marketplace or HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=markmalek&repository=instrument-live-card&category=plugin)

## Screenshots

<img width="49%" alt="Four live cards in dark mode, at night: a pool camera playing its feed, a spa camera that is offline, a pool card with Spanish words, and a game room lit by its accent lights with a film's cover art on its TV" src="https://raw.githubusercontent.com/markmalek/instrument-live-card/main/assets/cards-dark.png" /> <img width="49%" alt="The same cards in light mode, by day: the pool shows its picture, and the game room's lights are off" src="https://raw.githubusercontent.com/markmalek/instrument-live-card/main/assets/cards-light.png" />

These are the card under Home Assistant's default theme, on a made-up home. The
pictures are illustrations of the author's own pool and game room, and the cover art
on the TV is made up. Try it in your browser:
[live demo](https://markmalek.github.io/instrument-live-card/). The demo has no camera,
so its "feed" is the pool's picture, drifting under a clock.

## What it needs

- **Home Assistant 2026.5 or later.** It is tested on 2026.5 and 2026.11; the
  Marketplace and HACS do not offer it to an older version.
- **Entities:** a `camera` for the feed, or any entity whose state should pick the
  picture, or neither: a fixed picture is enough. An overlay needs an entity that has a
  picture of its own, such as a `media_player`, an `image` or a `camera`.
- **Pictures** you supply, by their address. A file in the `www` folder next to your
  `configuration.yaml` has the address `/local/<file>`.
- **No integration** and no other card.

## Install

### With the Marketplace or HACS

1. Click the button above, or add the repository by hand:
   - **Home Assistant 2026.11 and later (Marketplace):** Marketplace → **Add from
     link**, and paste `https://github.com/markmalek/instrument-live-card`.
   - **HACS:** ⋮ menu → **Custom repositories**, add the same link with the type
     **Dashboard**.
2. Open **Instrument Live Card** and install it. The dashboard resource is added for
   you.
3. Reload the browser tab.

### By hand

1. Download `instrument-live-card.js` from the
   [latest release](https://github.com/markmalek/instrument-live-card/releases/latest).
2. Copy it to the `www` folder next to your `configuration.yaml`.
3. Add a dashboard resource (Settings → Dashboards → ⋮ → Resources) with the URL
   `/local/instrument-live-card.js` and the type **JavaScript module**.

## Add it to a dashboard

Edit a dashboard, choose **Add card** and search for **Instrument Live**. The form
covers every option; **Show code editor** takes the same options as YAML.

<img width="60%" alt="The card's visual editor: the camera, the name, and sections for the picture, the shape and feed, the overlays, the words and the tap behavior, with a live preview beside the form" src="https://raw.githubusercontent.com/markmalek/instrument-live-card/main/assets/editor.png" />

In the form, each overlay has a field for each of its options. `state_image` and an
overlay's `corners` are small YAML boxes inside the form, because one is a map and the
other a list of points.

The form turns itself off, and Home Assistant shows the code editor, for a config it
cannot show: `overlays` that is not a list of entries, or `labels` or `state_image`
that is not a group of `name: text` pairs.

## Examples

### A camera, with a picture for day and night

```yaml
type: custom:instrument-live-card
name: Garden
camera_entity: camera.garden
image_entity: sun.sun
state_image:
  above_horizon: /local/pictures/garden-day.jpg
  below_horizon: /local/pictures/garden-night.jpg
```

Leave out `image_entity` and `state_image` and the picture is the camera's latest
still.

### A room whose picture follows its lights, with no camera

```yaml
type: custom:instrument-live-card
name: Den
image_entity: sensor.den_scene
state_image:
  day-off: /local/pictures/den-day-off.jpg
  day-on: /local/pictures/den-day-on.jpg
  night-off: /local/pictures/den-night-off.jpg
  night-on: /local/pictures/den-night-on.jpg
aspect_ratio: "4:3"
tap_action:
  action: navigate
  navigation_path: /lovelace/den
```

`sensor.den_scene` is a **Template** helper (Settings → Devices & services → Helpers)
that joins the things the pictures differ by into one state:

```jinja
{{ 'day' if is_state('sun.sun', 'above_horizon') else 'night' }}-{{ states('light.den_lamp') }}
```

`state_image` takes as many states as the entity has.

### The same room, with the TV's cover art on the TV in the drawing

```yaml
type: custom:instrument-live-card
name: Den
image_entity: sensor.den_scene
state_image:
  day-off: /local/pictures/den-day-off.jpg
  day-on: /local/pictures/den-day-on.jpg
  night-off: /local/pictures/den-night-off.jpg
  night-on: /local/pictures/den-night-on.jpg
aspect_ratio: "4:3"
overlays:
  - entity: media_player.den_tv
    corners: [[55, 32.67], [77, 34], [76.81, 50.5], [55.13, 50]]
    glare: true
    mask: /local/pictures/den-tv-mask.png
```

## Options

| Option | Default | What it does |
|---|---|---|
| `camera_entity` | | The camera whose feed the button shows. Without it the card has no button, and needs `image` or `image_entity` |
| `name` | | Read out with the button, and shown if no picture loads |
| `image` | | A fixed picture, by its address |
| `image_entity` | | An entity whose state picks the picture from `state_image`. An `image` or a `camera` entity also gives its own picture |
| `state_image` | | `state: address` pairs, as on Home Assistant's picture cards. Needs `image_entity` |
| `aspect_ratio` | `16:9` | The frame's shape: `16:9`, `4x3`, `4/3`, a number (width over height) or a percent (height as a share of the width) |
| `fit_mode` | `cover` | `cover` fills the frame and crops. `contain` shows all of the picture and the feed |
| `live_timeout` | `300` | Seconds the feed plays before the picture comes back. `0` for no limit |
| `overlays` | | Pictures drawn inside corners of the card's picture (below) |
| `labels` | English | Replaces the card's own words (below) |
| `tap_action` | `{ action: more-info }` | What a tap on the picture does (below) |

The picture is picked in this order: the `state_image` entry for the entity's state,
the entity's own picture, `image`, then the camera's latest still when there is a
camera.

Quote `"on"` and `"off"` in YAML where a state is one of them. Unquoted, some YAML
readers hand the card true and false.

### How the feed behaves

- **The picture comes first.** The feed starts only when you press **Live**.
- **No blank frame.** The feed loads under the picture, which fades out only once the
  feed is playing. Meanwhile the button reads **Connecting** and its dot pulses. If the
  feed has not started after 20 seconds, the button reads **No signal** for a moment
  and the picture stays.
- **Each screen decides for itself.** Starting the feed on a phone does not start it on
  a wall tablet. Nothing is written to Home Assistant.
- **It stops by itself.** The picture comes back after `live_timeout` seconds, and at
  once when the browser tab is hidden or you leave the view, so no stream is left
  running.
- **A camera with no reading.** When the camera is unavailable, unknown or gone, the
  button reads **Offline**, in gray, and takes no press. A camera that drops out while
  its feed plays brings the picture back.

The card does not open a stream itself. It uses the stream player Home Assistant's own
picture cards use, which picks WebRTC or HLS for the camera. That player is part of
Home Assistant's frontend, not of its documented card API, so a future Home Assistant
could change it; the card's picture and overlays do not depend on it.

### Overlays

Each entry in `overlays` draws one entity's own picture (a media player's cover art, a
camera's still, an `image` entity) inside four corners of the card's picture. It
follows the corners in perspective, so a TV drawn at an angle looks right, and it
scales with the card.

| Option | Default | What it does |
|---|---|---|
| `entity` | | The entity whose picture is drawn. Required |
| `corners` | | Four `[x, y]` points in percent of the card's picture: top-left, top-right, bottom-right, bottom-left. Required |
| `state_entity` | `entity` | The entity whose state `states` and `dim_states` are matched against. Set it when the picture's own entity has no useful state: an `image` entity's state is a time |
| `states` | `[playing, paused]` | The states in which the overlay shows. In any other state, or with no picture, it fades out |
| `fit` | `contain` | `contain` fits the whole picture inside the corners, with bars. `cover` fills them and crops |
| `dim_states` | `[paused]` | The states in which the picture is dimmed. `[]` never dims |
| `dim` | `0.6` | Brightness when dimmed, from `0` (black) to `1` (as it is) |
| `glare` | `false` | A faint sheen and a dark inner edge, so the picture reads as a screen |
| `mask` | | A picture the size of the card's picture whose opaque parts mark where the overlay may show. For something in the drawing that stands in front of the screen, such as a plant |

- The corners are measured on the card's picture, not on the frame, so the overlay
  stays in place with either `fit_mode` and at any size. They must go once around the
  shape in the order given.
- To find them, open the picture in an image editor, read the pixel position of each
  corner of the screen, and divide by the picture's width and height. Pictures drawn
  from the same view share one set of corners and one mask.
- A new picture (the next episode's art) fades in over the old one.
- Overlays fade out while the feed plays and come back with the picture.
- A picture that fails to load fades its overlay out instead of leaving a black screen.
- Overlays are drawn in the order listed. Two on the same screen (a streaming box and
  a game console on one TV) can share corners and a mask: whichever is in use shows.

Two devices on one TV, a streaming box by its playback state and a console's cover
while the console is on:

```yaml
overlays:
  - entity: media_player.den_tv
    corners: [[55, 32.67], [77, 34], [76.81, 50.5], [55.13, 50]]
    glare: true
  - entity: image.den_console_cover
    state_entity: sensor.den_console_status
    states: ["on"]
    corners: [[55, 32.67], [77, 34], [76.81, 50.5], [55.13, 50]]
    glare: true
```

## Taps and the keyboard

A tap on the picture opens the more-info dialog of the camera, or of the image entity
on a card with no camera. `tap_action` changes that:

```yaml
tap_action:
  action: more-info
  entity: light.den_lamp # another entity's dialog
```

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/den # another view
```

```yaml
tap_action:
  action: none
```

A card that shows only a fixed `image` has no entity to open, so a tap does nothing
unless `tap_action` names an entity or a view.

The picture and the **Live** button are two buttons: Tab reaches each, Enter or Space
presses it, and the one the keyboard is on has an outline. The **Live** pill draws 28
pixels high and takes a press on 44, so it stays small on the picture and easy under a
finger. Under a mouse its line lightens; pressed, it dims. Nothing on the card shows
only on hover. Fades are turned off for anyone who asks their system for less motion.

## Size

- **Sections view:** a whole section wide by default, and half a section at the least.
  Its height follows `aspect_ratio`.
- **Masonry view:** the card reports the height its shape gives it.

## Colors and themes

The card's frame is Home Assistant's own, so its background, border, corners and shadow
come from your theme as they do for the built-in cards, glass themes included. Spacing,
the text size, corners and the font read Home Assistant's design tokens.

Each color the card draws with reads, in order:

1. an `--instrument-*` variable, if your theme sets it (the
   [Instrument](https://github.com/markmalek/ha-instrument-theme) theme sets the first
   three);
2. a standard Home Assistant theme variable;
3. a built-in value.

| The card's color | `--instrument-*` | Home Assistant variable |
|---|---|---|
| The name, when no picture loads | `muted` | `--secondary-text-color` |
| The button's dot while connecting | `ac` | `--primary-color` |
| The button's dot while live | `danger` | `--error-color` |
| The keyboard focus ring | none | `--ha-color-focus`, then the accent |
| The button's backing | `scrim` | none: `rgb(8 11 18 / 0.55)` |
| The button's words, line and marks | `on-scrim` | none: `#f1f5f9` |
| Behind the feed, and behind an overlay's picture | `screen` | none: black |
| An overlay's sheen | `glare` | none: white |

The last four float on the picture or the feed, not on the theme's card, so they keep
one look under every theme, like the controls over any video. They have no Home
Assistant variable to read; a theme can still set them.

To point the card at a color of your own, set the `--instrument-*` name in your theme
(without the leading dashes, as themes write variables):

```yaml
My theme:
  instrument-danger: "#b91c1c"
  instrument-scrim: rgb(255 255 255 / 0.7)
  instrument-on-scrim: "#111827"
```

This is also how to use a theme that sets only Home Assistant's newer `--ha-color-*`
tokens for status colors, which the card does not read by itself:

```yaml
  instrument-danger: var(--ha-color-fill-danger-loud-resting)
```

## Words

`labels` replaces any of the card's words, for another language or other wording:

```yaml
labels:
  live: En vivo
  connecting: Conectando
  no_signal: Sin señal
  offline: Sin conexión
  show_live: Mostrar la cámara en vivo
  show_picture: Mostrar la imagen
  show_details: Mostrar detalles
  open_view: Abrir la vista
```

- `live`, `connecting`, `no_signal` and `offline` are the button's words.
- `show_live` and `show_picture` are read out by a screen reader for the button, and
  `show_details` and `open_view` for the picture, after the card's `name`.

## Help

- Something looks wrong, or an idea:
  [open an issue](https://github.com/markmalek/instrument-live-card/issues/new/choose).
- A question, or a dashboard to show:
  [Discussions](https://github.com/markmalek/instrument-live-card/discussions).
- The feed does not start: check that it plays in Home Assistant's own picture card
  with `camera_view: live`. The card uses the same player.
- A picture does not show in the companion app: give its address as a path on Home
  Assistant (`/local/...`), which the card completes for the app.
- After an update the card looks unchanged: reload the browser tab, or clear the
  companion app's frontend cache (Settings → Companion app → Debugging).

<!-- ha-marketplace:exclude-start -->

## Contributing

See [CONTRIBUTING.md](https://github.com/markmalek/instrument-live-card/blob/main/CONTRIBUTING.md)
for how to build the card, run it against a local Home Assistant and send a change, and
[CHANGELOG.md](https://github.com/markmalek/instrument-live-card/blob/main/CHANGELOG.md)
for what each release changed.

<!-- ha-marketplace:exclude-end -->

## License

[MIT](https://github.com/markmalek/instrument-live-card/blob/main/LICENSE)
