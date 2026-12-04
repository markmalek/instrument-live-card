import assert from "node:assert/strict";
import { test } from "node:test";
import { nextPhase, type Phase, type PhaseEvent } from "./phase";

const run = (events: PhaseEvent[], from: Phase = "picture") =>
  events.reduce((phase, event) => nextPhase(phase, event), from);

test("a tap connects, and the first frame makes it live", () => {
  assert.equal(run(["tap"]), "connecting");
  assert.equal(run(["tap", "ready"]), "live");
});

test("the picture comes back from live on a tap, when hidden, or when time is up", () => {
  for (const event of ["tap", "hidden", "expired", "failed"] as PhaseEvent[]) {
    assert.equal(nextPhase("live", event), "picture", event);
  }
});

test("connecting stops on a tap, when hidden, or when the feed fails", () => {
  for (const event of ["tap", "hidden", "failed"] as PhaseEvent[]) {
    assert.equal(nextPhase("connecting", event), "picture", event);
  }
  assert.equal(nextPhase("connecting", "expired"), "connecting");
});

test("events that mean nothing leave the phase alone", () => {
  for (const event of ["ready", "failed", "hidden", "expired"] as PhaseEvent[]) {
    assert.equal(nextPhase("picture", event), "picture", event);
  }
  assert.equal(nextPhase("live", "ready"), "live");
});
