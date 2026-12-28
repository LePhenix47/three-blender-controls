import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { OrbitControlsEventMap } from "three/examples/jsm/controls/OrbitControls.js";

import type { CursorImageSource } from "./cursor/cursor-images";
import CursorSwitch from "./cursor/CursorSwitch";
import type { VirtualCursorOption } from "./cursor/CursorSwitch";
import AxisViewSnapper from "./features/AxisViewSnapper";
import MiddleDragNavigator from "./features/MiddleDragNavigator";
import type { SnapSettings } from "./features/AxisViewSnapper";
import type { DragSettings } from "./features/MiddleDragNavigator";
import ProjectionSwitcher from "./features/ProjectionSwitcher";
import type { ProjectionCameras } from "./features/ProjectionSwitcher";
import WalkController from "./features/WalkController";
import type { WalkSettings } from "./features/WalkController";
import TouchOrbitWatcher from "./features/TouchOrbitWatcher";
import KeyBindings from "./KeyBindings";
import type { BlenderAction, Bindings } from "./KeyBindings";
import type {
  AxisViewName,
  SideViewAxis,
  ViewGizmoHandle,
  VirtualCursorHandle,
} from "./types";
import { AXIS_ALIGNED_THRESHOLD, matchUpToView } from "./utils";

/** Everything the features read while running. Change any value live, e.g. `controls.settings.walk.speed = 8`. */
export type BlenderControlsSettings = {
  snap: SnapSettings;
  walk: WalkSettings;
  drag: DragSettings;
  /** Blender's Auto Perspective: axis snaps ask for ortho, orbiting out of one asks for perspective. */
  autoPerspective: boolean;
};

export type BlenderControlsOptions = Partial<{
  /** Overrides some default combos, see `DEFAULT_BINDINGS`. */
  bindings: Partial<Bindings>;
  snap: Partial<SnapSettings>;
  walk: Partial<WalkSettings>;
  drag: Partial<DragSettings>;
  autoPerspective: boolean;
  /**
   * Swaps between a perspective and an orthographic camera by itself (Numpad 5, Auto Perspective).
   * Render with `controls.camera`, it's always the active camera. `false` only emits
   * `projectionchange` and leaves the swap to you.
   */
  manageProjection: boolean;
  /**
   * Your own counterpart camera for `manageProjection`, e.g. an ortho camera with other near/far
   * or layers. Left out, it gets created with the main camera's near/far. The lib still sizes the
   * ortho frustum on each switch, so the view keeps its size.
   */
  orthographicCamera: THREE.OrthographicCamera;
  /** Same as `orthographicCamera`, for apps that start with an orthographic camera. */
  perspectiveCamera: THREE.PerspectiveCamera;
  /**
   * Built-in DOM cursor shown during pointer-locked drags, unless `attachCursor` gave another one.
   * `true` picks the OS-looking image, `false` shows none, `{ src }` uses your own: one URL for
   * every OS, or one per OS like `{ src: { windows: url, mac: url } }`. `{ element }` shows your
   * own element, still shown, hidden and positioned by the lib. Tip point and size: see the
   * `--bc-cursor-hotspot-*` and `--bc-cursor-scale` variables in `blender-controls.css`.
   */
  virtualCursor: VirtualCursorOption;
}>;

export type BlenderControlsEventMap = OrbitControlsEventMap & {
  /**
   * The projection changed. With `manageProjection` (default) the swap is done and `controls.camera`
   * is the new camera. Without it, this is a request: swap the camera, then set `controls.object`.
   */
  projectionchange: { isPerspective: boolean };
  /** The ortho axis view changed (`"y"` for top/bottom), `null` once it's no longer one. */
  sideviewchange: { axis: SideViewAxis | null };
  walkstart: Record<never, never>;
  walkend: { confirmed: boolean };
  /** Fired at the end of every `update()`, once the camera is in place for this frame. */
  update: Record<never, never>;
};

type BlenderControlsEventType = Extract<keyof BlenderControlsEventMap, string>;

/**
 * `OrbitControls` with Blender's viewport navigation on top. Each feature is its own class
 * (`AxisViewSnapper`, `MiddleDragNavigator`, `WalkController`) and moves the camera through this
 * class' public API only (`orbit`, `pan`, `target`, ...).
 *
 * `enabled` doubles as a lock: the running feature sets it to `false`, so the others can't start.
 */
class BlenderControls extends OrbitControls {
  public static readonly CONFIG = {
    defaults: {
      autoPerspective: true,
      manageProjection: true,
      virtualCursor: true,
    },
    // ? Caps the measured frame time, so a frame after a long pause (hidden tab) doesn't teleport a walk.
    maxMeasuredDeltaSeconds: 0.1,
  } as const;

  /** Live settings, see {@link BlenderControlsSettings}. */
  public readonly settings: BlenderControlsSettings;

  private readonly keyBindings: KeyBindings;
  private readonly cursorSwitch: CursorSwitch;

  private readonly axisViewSnapper: AxisViewSnapper;
  private readonly middleDragNavigator: MiddleDragNavigator;
  private readonly touchOrbitWatcher: TouchOrbitWatcher;
  private readonly walkController: WalkController;
  private readonly projectionSwitcher: ProjectionSwitcher | null;

  private viewGizmo: ViewGizmoHandle | null = null;
  private sideViewAxis: SideViewAxis | null = null;
  private readonly viewDirection = new THREE.Vector3();
  /**
   * The camera's `up` at creation: orbit and walk turn around it. Orbiting over the top turns
   * `object.up` with the camera, `dispose()` puts it back to this.
   */
  public readonly worldUp: THREE.Vector3;
  // ? -1 when a drag starts upside down: horizontal drags turn the other way, so they still follow
  // ? the mouse on screen. Kept for the whole drag, like Blender, so going over the top mid-drag doesn't flip it.
  private orbitYawSign = 1;
  // ? Set by an axis snap (gizmo click, numpad), cleared by orbiting or walking. The side view
  // ? needs it, so orbiting close to an axis by hand doesn't trigger it.
  private isOnSnappedView = false;
  // ? For measuring the frame time when `update()` gets no delta.
  private lastUpdateTime: number | null = null;

  /** The perspective camera `manageProjection` switches to, `null` when it's off. Tweak it freely. */
  public get perspectiveCamera(): THREE.PerspectiveCamera | null {
    return this.projectionSwitcher?.perspective ?? null;
  }

  /** The orthographic camera `manageProjection` switches to, `null` when it's off. Its frustum is resized on each switch. */
  public get orthographicCamera(): THREE.OrthographicCamera | null {
    return this.projectionSwitcher?.orthographic ?? null;
  }

  /**
   * The camera to render with: `renderer.render(scene, controls.camera)`. With `manageProjection`
   * it's whichever camera is active, so it changes on Numpad 5. Same as OrbitControls' `object`.
   */
  public get camera(): THREE.Camera {
    return this.object;
  }

  /** True unless the active camera is orthographic. */
  // ? The camera only knows its type, OrbitControls is typed for any `Camera`.
  public get isPerspective(): boolean {
    return !("isOrthographicCamera" in this.object);
  }

  constructor(
    object: THREE.Camera,
    domElement: HTMLElement | SVGElement | null,
    options: BlenderControlsOptions = {},
  ) {
    super(object, domElement);
    this.worldUp = object.up.clone();

    const { defaults } = BlenderControls.CONFIG;
    const {
      bindings = {},
      snap = {},
      walk = {},
      drag = {},
      autoPerspective = defaults.autoPerspective,
      manageProjection = defaults.manageProjection,
      orthographicCamera,
      perspectiveCamera,
      virtualCursor = defaults.virtualCursor,
    } = options;

    // ? Blender keeps left/right click for selection, and `MiddleDragNavigator` handles the middle button itself.
    this.mouseButtons.LEFT = null;
    this.mouseButtons.MIDDLE = null;
    this.mouseButtons.RIGHT = null;

    this.settings = {
      snap: { ...AxisViewSnapper.CONFIG.defaults, ...snap },
      walk: { ...WalkController.CONFIG.defaults, ...walk },
      drag: { ...MiddleDragNavigator.CONFIG.defaults, ...drag },
      autoPerspective,
    };
    this.keyBindings = new KeyBindings(bindings);
    this.cursorSwitch = new CursorSwitch(virtualCursor);

    const { settings, keyBindings } = this;
    this.axisViewSnapper = new AxisViewSnapper(
      this,
      keyBindings,
      settings.snap,
    );
    this.middleDragNavigator = new MiddleDragNavigator(
      this,
      keyBindings,
      this.cursorSwitch,
      settings.drag,
    );
    this.touchOrbitWatcher = new TouchOrbitWatcher(this);
    this.walkController = new WalkController(this, keyBindings, settings.walk);
    this.projectionSwitcher = BlenderControls.createProjectionSwitcher(
      object,
      manageProjection,
      { orthographicCamera, perspectiveCamera },
    );

    this.keyBindings.on("toggleProjection", this.onToggleProjection);
    // ? Same directions as dragging the mouse that way.
    this.keyBindings.on("orbitLeft", () => this.orbitStep(-1, 0));
    this.keyBindings.on("orbitRight", () => this.orbitStep(1, 0));
    this.keyBindings.on("orbitUp", () => this.orbitStep(0, -1));
    this.keyBindings.on("orbitDown", () => this.orbitStep(0, 1));
  }

  /** Shows `handle` during pointer-locked drags instead of the built-in cursor, e.g. a React component. */
  public attachCursor(handle: VirtualCursorHandle): void {
    this.cursorSwitch.attach(handle);
  }

  /**
   * Replaces the built-in cursor, same values as the `virtualCursor` option: `false` turns it off,
   * `true` brings back the OS-looking one, `{ src }` or `{ element }` swap it. Attached cursors
   * (`attachCursor`) still win over it.
   */
  public setVirtualCursor(option: VirtualCursorOption): void {
    this.cursorSwitch.setBuiltIn(option);
  }

  /**
   * Swaps the built-in cursor's image, same values as the `virtualCursor` option's `src`.
   * `undefined` goes back to the OS-looking one. Attached cursors (`attachCursor`) pick their own image.
   */
  public setCursorImage(image?: CursorImageSource): void {
    this.cursorSwitch.setBuiltInImage(image);
  }

  /** Hands `handle` the camera's orientation every frame, `null` to stop. */
  public attachViewGizmo(handle: ViewGizmoHandle | null): void {
    this.viewGizmo = handle;
  }

  /**
   * Switches to perspective (`true`) or orthographic (`false`), same as Numpad 5. Does nothing if
   * it's already that projection. Without `manageProjection`, only emits the request.
   */
  public setPerspective(isPerspective: boolean): void {
    this.requestProjection(isPerspective);
  }

  /** Tweens to an axis view, same as its numpad shortcut. */
  public snapToView(view: AxisViewName): void {
    this.axisViewSnapper.snapTo(view);
  }

  /** Copy of the current key bindings, e.g. to save them. */
  public getBindings(): Bindings {
    return this.keyBindings.getBindings();
  }

  /** Replaces several bindings as given, without resolving conflicts. Meant for restoring saved bindings. */
  public setBindings(bindings: Partial<Bindings>): void {
    this.keyBindings.setBindings(bindings);
  }

  /** Binds `combo` to `action`, returns the action that lost that combo, if any. */
  public setBinding(
    action: BlenderAction,
    combo: string,
  ): BlenderAction | null {
    return this.keyBindings.setBinding(action, combo);
  }

  /** Hands the next combo the user presses to `onCaptured` instead of triggering its action, for rebind UIs. */
  public captureNextCombo(onCaptured: (combo: string) => void): void {
    this.keyBindings.captureNextCombo(onCaptured);
  }

  /**
   * Blender's turntable orbit, `left`/`up` in radians like OrbitControls' `rotateLeft`/`rotateUp`.
   * Unlike those, nothing stops at the poles: it turns around the world's up axis and the camera's
   * own right axis, so going over the top leaves the view upside down, like Blender.
   */
  public orbit(left: number, up: number): void {
    const { object, target } = this;

    const right: THREE.Vector3 = new THREE.Vector3(1, 0, 0).applyQuaternion(
      object.quaternion,
    );
    const rotation: THREE.Quaternion = new THREE.Quaternion()
      .setFromAxisAngle(this.worldUp, -left * this.orbitYawSign)
      .multiply(new THREE.Quaternion().setFromAxisAngle(right, -up));

    // ? Same rotation for the position around the target and for the camera itself.
    const offset: THREE.Vector3 = object.position.clone().sub(target).applyQuaternion(rotation);
    object.position.copy(target).add(offset);
    object.quaternion.premultiply(rotation);

    // ? OrbitControls aims the camera with `lookAt`, which levels it to `up`: `up` has to follow upside-down views.
    matchUpToView(object, this.worldUp);
    this.update();
  }

  /** Host hook for `AxisViewSnapper`: Auto Perspective switches axis views to ortho. */
  public onAxisSnap(): void {
    // ? Axis views are level, the snap measures its angles around the world's up.
    this.object.up.copy(this.worldUp);
    this.isOnSnappedView = true;
    if (!this.settings.autoPerspective) return;

    this.requestProjection(false);
  }

  /** Host hook for `MiddleDragNavigator`: Auto Perspective leaves ortho when orbiting out of an axis view. */
  public onOrbitStart(): void {
    const wasOnSnappedView: boolean = this.takeOverForOrbit();
    // ? Only a snapped view counts, like Blender: an ortho view orbited close to an axis by hand stays ortho.
    if (!this.settings.autoPerspective || !wasOnSnappedView) return;

    this.requestProjection(true);
  }

  /** Starts an orbit: stops a running snap, leaves the snapped view and picks the yaw direction. Returns whether the camera was on a snapped view. */
  private takeOverForOrbit(): boolean {
    // ? The orbit takes over the camera, a snap still turning would fight it.
    this.axisViewSnapper.cancel();

    const wasOnSnappedView: boolean = this.isOnSnappedView;
    this.isOnSnappedView = false;
    this.orbitYawSign = this.object.up.dot(this.worldUp) < 0 ? -1 : 1;

    return wasOnSnappedView;
  }

  /** Host hook for `WalkController`. */
  public onWalkStart(): void {
    this.axisViewSnapper.cancel();
    this.isOnSnappedView = false;
    // ? Walking happens in perspective, an ortho view gives no sense of moving forward.
    this.requestProjection(true);
    this.emit("walkstart", {});
  }

  /** Host hook for `WalkController`, `confirmed` is false when the walk got cancelled. */
  public onWalkEnd(confirmed: boolean): void {
    this.emit("walkend", { confirmed });
  }

  /**
   * Orbits as usual, or moves the camera with `WalkController` while walking. Call it every frame.
   * `deltaTime` (seconds) is optional, it gets measured when left out.
   */
  public override update(deltaTime?: number | null): boolean {
    // ? `super()` already calls `update()` once, before any field below exists.
    if (!this.walkController) return super.update(deltaTime);

    const deltaSeconds: number = deltaTime ?? this.measureDeltaSeconds();
    this.lastUpdateTime = performance.now();

    if (!this.isPerspective) this.projectionSwitcher?.syncOrthographic(this.getDistance());

    const hasChanged: boolean = this.walkController.isActive
      ? this.tickWalk(deltaSeconds)
      : this.tickOrbit(deltaSeconds);

    this.foldOrthographicZoom();

    this.viewGizmo?.setOrientation(this.object.quaternion);
    this.updateSideViewAxis();
    this.emit("update", {});

    return hasChanged;
  }

  public override dispose(): void {
    this.object.up.copy(this.worldUp);
    this.axisViewSnapper.destroy();
    this.middleDragNavigator.destroy();
    this.touchOrbitWatcher.destroy();
    this.walkController.destroy();
    this.keyBindings.dispose();
    this.cursorSwitch.destroy();

    super.dispose();
  }

  /** Only cameras with a projection to switch can be managed, anything else keeps the event-only behavior. */
  private static createProjectionSwitcher(
    camera: THREE.Camera,
    manageProjection: boolean,
    cameras: ProjectionCameras,
  ): ProjectionSwitcher | null {
    if (!manageProjection) return null;

    if (
      !(camera instanceof THREE.PerspectiveCamera) &&
      !(camera instanceof THREE.OrthographicCamera)
    ) {
      return null;
    }

    return new ProjectionSwitcher(camera, cameras);
  }

  /** Blender's Numpad 4/6/8/2: one `settings.snap.orbitStepDeg` turn. */
  private orbitStep(horizontal: number, vertical: number): void {
    if (!this.enabled) return;

    const step: number = THREE.MathUtils.degToRad(this.settings.snap.orbitStepDeg);
    // ? Unlike a drag, Blender's numpad orbit never switches the projection, even out of a snapped view.
    this.takeOverForOrbit();
    this.orbit(horizontal * step, vertical * step);
  }

  private onToggleProjection = (): void => {
    this.requestProjection(!this.isPerspective);
  };

  /** Swaps the camera (managed) or asks the app to, only when it differs from the current one. */
  private requestProjection(isPerspective: boolean): void {
    if (isPerspective === this.isPerspective) return;

    const { projectionSwitcher } = this;
    if (projectionSwitcher) {
      this.object = projectionSwitcher.switchTo(
        isPerspective,
        this.object,
        this.getDistance(),
      );
    }

    this.emit("projectionchange", { isPerspective });
  }

  /** Seconds since the last `update()`, capped. 0 on the first frame. */
  private measureDeltaSeconds(): number {
    const { lastUpdateTime } = this;
    if (lastUpdateTime === null) return 0;

    const { maxMeasuredDeltaSeconds } = BlenderControls.CONFIG;
    const elapsedSeconds: number = (performance.now() - lastUpdateTime) / 1_000;

    return Math.min(elapsedSeconds, maxMeasuredDeltaSeconds);
  }

  /** Walk moves the camera itself, so the frame always counts as changed. */
  private tickWalk(deltaSeconds: number): boolean {
    this.walkController.tick(deltaSeconds);
    return true;
  }

  /** Snap tween first: it places the camera, OrbitControls' own update then aims it. */
  private tickOrbit(deltaSeconds: number): boolean {
    this.axisViewSnapper.tick(deltaSeconds);
    return super.update(deltaSeconds);
  }

  /** Turns an ortho zoom into orbit distance, the way Blender's ortho views zoom. */
  private foldOrthographicZoom(): void {
    const { projectionSwitcher, axisViewSnapper } = this;
    // ? An ortho camera the app brought keeps its fixed near/far, moving it closer could clip the scene.
    if (this.isPerspective || !projectionSwitcher?.ownsOrthographic) return;
    // ? A snap tween holds the distance it started with, the zoom gets folded once it ends.
    if (axisViewSnapper.isActive) return;

    const { zoom } = projectionSwitcher.orthographic;
    if (zoom === 1) return;

    // ? A single distance for both projections: switching back to perspective keeps the zoom, and
    // ? the camera position (what apps persist) carries it.
    const distance: number = THREE.MathUtils.clamp(
      this.getDistance() / zoom,
      this.minDistance,
      this.maxDistance,
    );
    const { position } = this.object;
    position.sub(this.target).setLength(distance).add(this.target);

    projectionSwitcher.refitOrthographic(distance);
  }

  /** Emits `sideviewchange` when the camera enters, leaves or switches ortho axis view. */
  private updateSideViewAxis(): void {
    const axis: SideViewAxis | null = this.getSideViewAxis();
    if (axis === this.sideViewAxis) return;

    this.sideViewAxis = axis;
    this.emit("sideviewchange", { axis });
  }

  /** World axis the camera looks along in an ortho axis view, `null` in any other view. */
  private getSideViewAxis(): SideViewAxis | null {
    if (this.isPerspective || !this.isOnSnappedView) return null;

    const { x, y, z } = this.object.getWorldDirection(this.viewDirection);
    if (Math.abs(x) > AXIS_ALIGNED_THRESHOLD) return "x";
    if (Math.abs(y) > AXIS_ALIGNED_THRESHOLD) return "y";
    if (Math.abs(z) > AXIS_ALIGNED_THRESHOLD) return "z";

    return null;
  }

  /** `dispatchEvent` typed for this class' extra events, OrbitControls only types its own. */
  private emit<T extends BlenderControlsEventType>(
    type: T,
    data: Omit<BlenderControlsEventMap[T], "type">,
  ): void {
    const dispatcher =
      this as unknown as THREE.EventDispatcher<BlenderControlsEventMap>;
    dispatcher.dispatchEvent({ type, ...data } as never);
  }
}

// ? Merges typed overloads for the extra events into the class, so listeners get `isPerspective`, `axis`...
interface BlenderControls {
  addEventListener<T extends BlenderControlsEventType>(
    type: T,
    listener: THREE.EventListener<BlenderControlsEventMap[T], T, this>,
  ): void;
  removeEventListener<T extends BlenderControlsEventType>(
    type: T,
    listener: THREE.EventListener<BlenderControlsEventMap[T], T, this>,
  ): void;
}

export default BlenderControls;
