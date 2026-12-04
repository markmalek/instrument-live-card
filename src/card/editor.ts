// The card's visual editor: a form Home Assistant draws from this description, with
// the same controls its own cards use. The card ships no editor element of its own.
//
// The overlays get a field for each of their options. What is a map or a list of
// points (`state_image`, an overlay's `corners`) is a YAML box inside the form. Home
// Assistant keeps every key of the config the form does not show, so nothing is lost by
// an edit made in it. A config the form cannot show at all turns the form off, and Home
// Assistant opens its YAML editor instead (assertConfig).

import { FITS, type FitMode, type RawConfig, TAP_ACTIONS } from "./config";

/** A field or a group of fields, as Home Assistant's form reads it. */
export type FormSchema = Record<string, unknown>;

/** What Home Assistant hands back when it asks for a field's label or help. */
interface Asked {
  name: string;
  label?: string;
  helper?: string;
}

export interface ConfigForm {
  schema: FormSchema[];
  /** The label for a field; undefined leaves Home Assistant's own. */
  computeLabel: (schema: Asked) => string | undefined;
  /** A longer text under a field. */
  computeHelper: (schema: Asked) => string | undefined;
  /** Throws for a config the form cannot show. */
  assertConfig: (config: RawConfig) => void;
}

const TEXT = { text: {} };
const BOOLEAN = { boolean: {} };
const ENTITY = { entity: {} };
const CAMERA = { entity: { filter: { domain: "camera" } } };
/** A list of states, typed one at a time. */
const STATES = { text: { multiple: true } };
const YAML = { object: {} };
const SECONDS = { number: { mode: "box", min: 0, step: 1, unit_of_measurement: "s" } };
const BRIGHTNESS = { number: { mode: "slider", min: 0, max: 1, step: 0.05 } };

const FIT_WORDS: Record<FitMode, string> = {
  cover: "Fill the frame and crop",
  contain: "Show all of it",
};
const FIT = {
  select: {
    mode: "dropdown",
    options: FITS.map((value) => ({ value, label: FIT_WORDS[value] })),
  },
};

/** One field: an option's name in YAML, its control, its label and its help. */
const field = (name: string, selector: object, label: string, helper?: string): FormSchema => ({
  name,
  selector,
  label,
  ...(helper ? { helper } : {}),
});

/** Fields side by side, written straight into the config (no key of their own). */
const row = (...schema: FormSchema[]): FormSchema => ({
  type: "grid",
  name: "",
  flatten: true,
  schema,
});

/** A section that opens, written straight into the config. */
const section = (title: string, ...schema: FormSchema[]): FormSchema => ({
  type: "expandable",
  name: "",
  flatten: true,
  title,
  schema,
});

/** A section that opens and holds one option's own keys: `labels`. */
const group = (name: string, title: string, ...schema: FormSchema[]): FormSchema => ({
  type: "expandable",
  name,
  title,
  schema,
});

const OVERLAYS = {
  object: {
    multiple: true,
    label_field: "entity",
    description_field: "state_entity",
    fields: {
      entity: { label: "Entity whose picture is drawn", required: true, selector: ENTITY },
      corners: {
        label:
          "Corners in percent of the picture: top-left, top-right, bottom-right, bottom-left (YAML)",
        required: true,
        selector: YAML,
      },
      state_entity: { label: "Entity whose state shows and dims it", selector: ENTITY },
      states: { label: "Shows in these states", selector: STATES },
      fit: { label: "How its picture fills the corners", selector: FIT },
      dim_states: { label: "Dimmed in these states", selector: STATES },
      dim: { label: "Brightness when dimmed", selector: BRIGHTNESS },
      glare: { label: "A sheen, so it reads as a screen", selector: BOOLEAN },
      mask: { label: "Mask: a picture of where it may show", selector: TEXT },
    },
  },
};

export const SCHEMA: FormSchema[] = [
  field(
    "camera_entity",
    CAMERA,
    "Camera",
    "The camera whose feed the button shows. Left empty, the card is a picture with no button.",
  ),
  field("name", TEXT, "Name", "Read out with the button, and shown if no picture loads."),
  section(
    "Picture",
    field("image", TEXT, "Fixed picture", "The address of a picture."),
    field(
      "image_entity",
      ENTITY,
      "Picture by state: the entity",
      "An image or a camera entity also gives its own picture.",
    ),
    field(
      "state_image",
      YAML,
      "Picture by state: the pictures (YAML)",
      "One line for each state: the address of its picture.",
    ),
  ),
  section(
    "Shape and feed",
    row(
      field("aspect_ratio", TEXT, "Shape", "Width to height, such as 16:9 or 4:3."),
      field("fit_mode", FIT, "How the picture and the feed fill it"),
    ),
    field(
      "live_timeout",
      SECONDS,
      "Seconds the feed plays",
      "The picture comes back after this long. 0 for no limit.",
    ),
  ),
  section(
    "Overlays",
    field(
      "overlays",
      OVERLAYS,
      "Pictures drawn inside the picture",
      "An entity's picture drawn inside four corners, such as cover art on a TV in a drawing of a room.",
    ),
  ),
  group(
    "labels",
    "Words",
    row(field("live", TEXT, "Live"), field("connecting", TEXT, "Connecting")),
    row(field("no_signal", TEXT, "No signal"), field("offline", TEXT, "Offline")),
    row(
      field("show_live", TEXT, "Read out: show the live feed"),
      field("show_picture", TEXT, "Read out: show the picture"),
    ),
    row(
      field("show_details", TEXT, "Read out: show details"),
      field("open_view", TEXT, "Read out: open the view"),
    ),
  ),
  section(
    "Behavior",
    field(
      "tap_action",
      { ui_action: { actions: [...TAP_ACTIONS], default_action: "more-info" } },
      "Tap behavior",
      "What a tap on the picture does. More info opens the camera, or the image entity on a card with no camera.",
    ),
  ),
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const none = (value: unknown) => value === undefined || value === null;

const cannot = (what: string): never => {
  // Home Assistant adds that the config can still be edited as YAML.
  throw new Error(`The form cannot show ${what}.`);
};

function assertConfig(config: RawConfig): void {
  const overlays: unknown = config.overlays;
  if (!none(overlays) && !(Array.isArray(overlays) && overlays.every(isObject))) {
    cannot("overlays that are not a list of entries");
  }
  for (const key of ["labels", "state_image"] as const) {
    if (!none(config[key]) && !isObject(config[key])) {
      cannot(`${key} that is not a group of name: text pairs`);
    }
  }
}

/** What Home Assistant asks the card for when it opens the card's editor. */
export function configForm(): ConfigForm {
  return {
    schema: SCHEMA,
    computeLabel: (schema) => schema.label,
    computeHelper: (schema) => schema.helper,
    assertConfig,
  };
}
