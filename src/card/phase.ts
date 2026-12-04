// What the card is showing, and what moves it from one thing to the next.
//
//   picture ── tap ──▶ connecting ── first frame ──▶ live
//      ▲                  │ tap, hidden, failed          │ tap, hidden, time up
//      └──────────────────┴──────────────────────────────┘
//
// While connecting, the feed starts under the picture; the picture fades out only once
// the feed has a frame to show, so the card never shows an empty frame or a spinner.

export type Phase = "picture" | "connecting" | "live";

export type PhaseEvent =
  /** The button was pressed. */
  | "tap"
  /** The feed has drawn its first frame. */
  | "ready"
  /** The feed did not start in time, or the camera went away. */
  | "failed"
  /** The page was hidden or the card left it. */
  | "hidden"
  /** The feed has played for the card's live_timeout. */
  | "expired";

/** The phase after `event`; the same phase when the event means nothing there. */
export function nextPhase(phase: Phase, event: PhaseEvent): Phase {
  switch (phase) {
    case "picture":
      return event === "tap" ? "connecting" : "picture";
    case "connecting":
      if (event === "ready") return "live";
      return event === "expired" ? "connecting" : "picture";
    case "live":
      return event === "ready" ? "live" : "picture";
  }
}
