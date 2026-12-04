// Which picture the card shows while the feed is off.

import type { LiveConfig } from "./config";

/** The part of an entity's state this card reads. */
export interface HaState {
  state: string;
  attributes?: Record<string, unknown>;
}

const pictureOf = (state: HaState | undefined): string | undefined => {
  const picture = state?.attributes?.entity_picture;
  return typeof picture === "string" && picture ? picture : undefined;
};

/**
 * The picture's address, in the order a picture card picks one:
 *
 *   1. the `state_image` entry for the image entity's state;
 *   2. the image entity's own picture (an `image.` or `camera.` entity has one);
 *   3. the fixed `image`;
 *   4. the camera's latest still, so a card with no picture set still shows the scene.
 *
 * Null when none of those gives one. A card with no camera stops at the fixed `image`.
 */
export function pictureFor(config: LiveConfig, states: Record<string, HaState>): string | null {
  const entity = config.imageEntity ? states[config.imageEntity] : undefined;
  if (entity) {
    const byState = config.stateImage[entity.state];
    if (byState) return byState;
    const own = pictureOf(entity);
    if (own) return own;
  }
  const still = config.camera ? pictureOf(states[config.camera]) : undefined;
  return config.image ?? still ?? null;
}

/** Whether the camera can be asked for a feed. */
export function cameraOnline(state: HaState | undefined): boolean {
  return !!state && state.state !== "unavailable" && state.state !== "unknown";
}
