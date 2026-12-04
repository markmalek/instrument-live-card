# Security

Instrument Live Card is JavaScript that runs in your browser as part of your Home
Assistant dashboards, with the same access to Home Assistant that the dashboard has.
It reads the states of the entities in its config. When you press its button it puts
Home Assistant's own stream player in the card, which plays the camera's feed as the
built-in picture cards do. When you tap the picture it asks Home Assistant to open an
entity's dialog or to move to the view its config names. It shows pictures only from
the addresses its config or its entities give; beyond that it makes no network request,
and it stores nothing.

Problems worth reporting include: text from a config or an entity reaching the page as
markup or as CSS, a feed that keeps playing after the card says it has stopped, the
card loading anything from an address its config did not give, and a flaw in this
repository's build or release setup.

## Reporting a problem

Please don't open a public issue. Report it privately instead:
[open a security advisory](https://github.com/markmalek/instrument-live-card/security/advisories/new).

You'll get a reply within a week. Fixes go out as a new release, and the advisory is
published once people can update.

## Supported versions

Only the latest release gets fixes.

## How releases are made

The file the Marketplace installs is built by this repository's release workflow from
the tagged commit and attached to the release by that workflow. No file built on a
maintainer's computer is uploaded.
