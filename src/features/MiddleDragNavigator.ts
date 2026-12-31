import * as THREE from "three";

import type CursorSwitch from "../cursor/CursorSwitch";
import type KeyBindings from "../KeyBindings";
import type { BlenderAction } from "../KeyBindings";
import PointerLockFeature from "./PointerLockFeature";

type MiddleDragMode = "rotate" | "pan" | "zoom" | "dolly";

export type DragSettings = {
  zoomSensitivity: number;
  dollySensitivity: number;
};

type MiddleDragHost = {
  readonly domElement: HTMLElement | SVGElement | null;
  readonly object: THREE.Camera;
  readonly target: THREE.Vector3;
  rotateSpeed: number;
  zoomSpeed: number;
  enabled: boolean;
  orbit(left: number, up: number): void;
  pan(deltaX: number, deltaY: number): void;
  dollyIn(scale: number): void;
  dollyOut(scale: number): void;
  getDistance(): number;
  update(): boolean;
  onOrbitStart(): void;
};

/**
 * Blender's middle-mouse navigation: plain drag orbits, the modifiers bound in {@link KeyBindings}
 * pan/zoom/dolly (Shift/Ctrl/Ctrl+Shift by default).
 *
 * The drag runs under pointer lock so it never hits the screen edge. A virtual cursor (see
 * `CursorSwitch`) replaces the hidden OS cursor and wraps around the canvas instead.
 */
class MiddleDragNavigator extends PointerLockFeature {
  public static readonly CONFIG = {
    // ? Tuned by feel, the scroll wheel's own factors expect much bigger deltas than a drag.
    defaults: { zoomSensitivity: 0.08, dollySensitivity: 0.003 } satisfies DragSettings,
    dragModes: new Map<string, MiddleDragMode>(
      Object.entries({
        panDrag: "pan",
        zoomDrag: "zoom",
        dollyDrag: "dolly",
      } as const),
    ),
  } as const;

  private dragMode: MiddleDragMode | null = null;
  // ? Mode picked on pointerdown, applied once the lock is granted.
  private pendingDragMode: MiddleDragMode | null = null;

  // ? Canvas bounds at drag start, the virtual cursor wraps inside them.
  private canvasRect: DOMRect = new DOMRect();
  // ? Virtual cursor position relative to the canvas' top-left corner.
  private readonly cursorPosition = { x: 0, y: 0 };

  // ? One controller per drag, aborting it removes both drag listeners at once.
  private dragAbortController: AbortController | null = null;

  protected get domElement(): HTMLElement | SVGElement | null {
    return this.host.domElement;
  }

  private get camera(): THREE.Camera {
    return this.host.object;
  }

  // ? The `Cursor` component is `position: fixed`, so it wants viewport coordinates.
  private get cursorClientX(): number {
    return this.canvasRect.left + this.cursorPosition.x;
  }

  private get cursorClientY(): number {
    return this.canvasRect.top + this.cursorPosition.y;
  }

  constructor(
    private readonly host: MiddleDragHost,
    private readonly keyBindings: KeyBindings,
    private readonly cursorSwitch: CursorSwitch,
    // ? Shared with `BlenderControls.settings` and read on every use, so changes apply live.
    private readonly settings: DragSettings,
  ) {
    super();

    // ? Typed by what both HTML and SVG elements share, TS can't pick an overload on the union itself.
    const element: GlobalEventHandlers | null = this.domElement;
    element?.addEventListener("pointerdown", this.onPointerDown, {
      signal: this.lifetimeSignal,
    });
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== THREE.MOUSE.MIDDLE) return;

    const { domElement } = this;
    if (!domElement || !this.host.enabled || this.dragMode) return;

    event.preventDefault();

    const { clientX, clientY } = event;
    this.pendingDragMode = this.resolveDragMode(event);
    this.canvasRect = domElement.getBoundingClientRect();
    this.cursorPosition.x = clientX - this.canvasRect.left;
    this.cursorPosition.y = clientY - this.canvasRect.top;

    this.requestLock(() => {
      this.pendingDragMode = null;
    });
  };

  private onDragPointerMove = ({
    movementX,
    movementY,
  }: PointerEvent): void => {
    if (!this.dragMode) return;

    const { width, height } = this.canvasRect;
    // ? Euclidean modulo wraps into [0, size) for negatives too, where `%` would return them negative.
    this.cursorPosition.x = THREE.MathUtils.euclideanModulo(this.cursorPosition.x + movementX, width);
    this.cursorPosition.y = THREE.MathUtils.euclideanModulo(this.cursorPosition.y + movementY, height);
    this.cursorSwitch.setPosition(this.cursorClientX, this.cursorClientY);

    this.dispatchDrag(this.dragMode, movementX, movementY);
  };

  private onDragPointerUp = (): void => {
    if (!this.dragMode) return;

    document.exitPointerLock();
  };

  protected onPointerLockAcquired(): void {
    if (this.pendingDragMode) this.startDrag(this.pendingDragMode);
  }

  protected onPointerLockReleased(): void {
    if (this.dragMode) this.endDrag();
  }

  /** Drag mode bound to the modifiers held at drag start, orbit when none match. */
  private resolveDragMode(event: PointerEvent): MiddleDragMode {
    const action: BlenderAction | undefined =
      this.keyBindings.resolveModifierAction(event);
    if (!action) return "rotate";

    // ? A modifier combo bound to a non-drag action (e.g. rebound by hand) also falls back to orbit.
    return MiddleDragNavigator.CONFIG.dragModes.get(action) ?? "rotate";
  }

  /** Shows the virtual cursor where the real one was, then starts listening to the mouse. */
  private startDrag(mode: MiddleDragMode): void {
    this.dragMode = mode;
    this.pendingDragMode = null;
    // ? Also stops OrbitControls' own pointerdown, which calls `setPointerCapture` and throws while locked.
    this.host.enabled = false;

    if (mode === "rotate") this.host.onOrbitStart();
    this.cursorSwitch.show(this.cursorClientX, this.cursorClientY);

    this.dragAbortController = new AbortController();
    const { signal } = this.dragAbortController;
    document.addEventListener("pointermove", this.onDragPointerMove, {
      signal,
    });
    document.addEventListener("pointerup", this.onDragPointerUp, { signal });
  }

  private endDrag(): void {
    this.dragMode = null;
    this.host.enabled = true;
    this.cursorSwitch.hide();
    this.dragAbortController?.abort();
    this.dragAbortController = null;
  }

  /** Runs the drag mode's camera move for one pointermove. */
  private dispatchDrag(
    mode: MiddleDragMode,
    movementX: number,
    movementY: number,
  ): void {
    switch (mode) {
      case "rotate":
        this.dragRotate(movementX, movementY);
        return;
      case "pan":
        this.host.pan(movementX, movementY);
        return;
      case "zoom":
        this.dragZoom(movementY);
        return;
      case "dolly":
        this.dragDolly(movementY);
        return;
    }
  }

  /** Same formula as OrbitControls' own drag: dragging the full canvas height turns 360°. */
  private dragRotate(movementX: number, movementY: number): void {
    const { domElement } = this;
    if (!domElement) return;

    const { clientHeight } = domElement;
    // ? A hidden or collapsed canvas has no height: dividing by it would turn the camera into NaN for good.
    if (clientHeight === 0) return;
    const { rotateSpeed } = this.host;
    const fullTurn: number = THREE.MathUtils.degToRad(360);

    this.host.orbit(
      (fullTurn * movementX * rotateSpeed) / clientHeight,
      (fullTurn * movementY * rotateSpeed) / clientHeight,
    );
  }

  /** Same scaling as OrbitControls' scroll wheel, fed the drag distance instead of a wheel notch. */
  private dragZoom(movementY: number): void {
    if (movementY === 0) return;

    const { zoomSensitivity } = this.settings;
    const scale: number = Math.pow(
      0.95,
      this.host.zoomSpeed * Math.abs(movementY) * zoomSensitivity,
    );

    // ? Dragging up zooms in, like Blender's Ctrl+MMB.
    if (movementY < 0) {
      this.host.dollyIn(scale);
      return;
    }

    this.host.dollyOut(scale);
  }

  /** Moves the camera and its target forward/back together, so the distance between them never changes. */
  private dragDolly(movementY: number): void {
    if (movementY === 0) return;

    const { dollySensitivity } = this.settings;
    const { target } = this.host;
    const { position } = this.camera;

    const forward: THREE.Vector3 = new THREE.Vector3()
      .subVectors(target, position)
      .normalize();
    const amount: number =
      -movementY * this.host.getDistance() * dollySensitivity;

    position.addScaledVector(forward, amount);
    target.addScaledVector(forward, amount);

    this.host.update();
  }

  public override destroy(): void {
    super.destroy();
    this.dragAbortController?.abort();
  }
}

export default MiddleDragNavigator;
