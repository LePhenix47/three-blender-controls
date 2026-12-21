import type BlenderControls from "../BlenderControls";

type TouchOrbitHost = Pick<
  BlenderControls,
  "domElement" | "enabled" | "onOrbitStart"
>;

/** Fingers on the screen for each OrbitControls touch gesture. */
enum TouchFingerCount {
  orbit = 1,
  // ? Pinch zoom and pan together, OrbitControls' default `TOUCH.DOLLY_PAN`.
  pan = 2,
}

/**
 * OrbitControls handles touch by itself (1 finger orbits, 2 fingers pinch and pan) but never calls
 * the host's `onOrbitStart`, so a touch orbit couldn't leave an ortho axis view (Auto Perspective).
 * This calls it once per one-finger drag, on its first move.
 */
class TouchOrbitWatcher {
  private readonly touchIds = new Set<number>();
  private hasStartedOrbit = false;
  private readonly abortController = new AbortController();

  constructor(private readonly host: TouchOrbitHost) {
    const { signal } = this.abortController;
    // ? Typed by what both HTML and SVG elements share, TS can't pick an overload on the union itself.
    const element: GlobalEventHandlers | null = host.domElement;

    element?.addEventListener("pointerdown", this.onPointerDown, { signal });
    element?.addEventListener("pointermove", this.onPointerMove, { signal });
    element?.addEventListener("pointerup", this.onPointerEnd, { signal });
    element?.addEventListener("pointercancel", this.onPointerEnd, { signal });
  }

  public destroy(): void {
    this.abortController.abort();
  }

  private onPointerDown = ({ pointerType, pointerId }: PointerEvent): void => {
    if (pointerType !== "touch") return;

    this.touchIds.add(pointerId);
  };

  // ? Waits for a move instead of the touch itself: a pinch puts its 2nd finger down before moving,
  // ? so zooming an ortho view keeps it ortho, like Blender.
  private onPointerMove = ({ pointerType }: PointerEvent): void => {
    if (pointerType !== "touch" || this.hasStartedOrbit) return;
    if (this.touchIds.size !== TouchFingerCount.orbit || !this.host.enabled) return;

    this.hasStartedOrbit = true;
    this.host.onOrbitStart();
  };

  private onPointerEnd = ({ pointerId }: PointerEvent): void => {
    this.touchIds.delete(pointerId);
    if (this.touchIds.size > 0) return;

    this.hasStartedOrbit = false;
  };
}

export default TouchOrbitWatcher;
