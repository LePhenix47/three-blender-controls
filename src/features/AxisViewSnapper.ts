import * as THREE from "three";

import type KeyBindings from "../KeyBindings";
import type { BlenderAction } from "../KeyBindings";
import type { AxisViewName } from "../types";
import { easeOutCubic, shortestAngleDelta } from "../utils";

type AxisView = {
  readonly action: BlenderAction;
  readonly azimuthDeg: number;
  readonly polarDeg: number;
};

type SphericalAngles = {
  polar: number;
  azimuth: number;
};

type SnapTween = {
  readonly from: SphericalAngles;
  readonly to: SphericalAngles;
  // ? Orbit distance at snap start, kept for the whole tween so a snap never zooms.
  readonly distance: number;
  // ? Summed from the frame deltas `tick()` receives.
  elapsedSeconds: number;
};

export type SnapSettings = {
  duration: number; // ? Seconds, 0 snaps instantly
  orbitStepDeg: number; // ? Degrees per Numpad 4/6/8/2 press, Blender's "Rotation Amount"
};

type AxisSnapHost = {
  enabled: boolean;
  readonly object: THREE.Camera;
  readonly target: THREE.Vector3;
  getPolarAngle(): number;
  getAzimuthalAngle(): number;
  getDistance(): number;
  onAxisSnap(): void;
};

/**
 * Blender's numpad views (1/3/7, Shift for the opposite side): tweens the camera onto an axis.
 *
 * Each frame it places the camera at the tween's angle around the target, and the host's
 * `update()` aims it right after, like any other camera move. It never calls back into the host's
 * update itself.
 */
class AxisViewSnapper {
  public static readonly CONFIG = {
    // ? At the poles (top/bottom) azimuth sets the view's roll, 0 keeps X pointing right like Blender.
    views: new Map<AxisViewName, AxisView>(
      Object.entries({
        front: { action: "viewFront", azimuthDeg: 0, polarDeg: 90 },
        back: { action: "viewBack", azimuthDeg: 180, polarDeg: 90 },
        right: { action: "viewRight", azimuthDeg: 90, polarDeg: 90 },
        left: { action: "viewLeft", azimuthDeg: -90, polarDeg: 90 },
        top: { action: "viewTop", azimuthDeg: 0, polarDeg: 0 },
        bottom: { action: "viewBottom", azimuthDeg: 0, polarDeg: 180 },
      }) as Array<[AxisViewName, AxisView]>,
    ),
    defaults: { duration: 0.35, orbitStepDeg: 15 } satisfies SnapSettings,
    // ? Straight up/down loses the azimuth (and with it the view's roll), OrbitControls stops just short too.
    poleMargin: 0.000_001,
  } as const;

  private tween: SnapTween | null = null;

  // ? Reused every frame instead of allocating.
  private readonly offset = new THREE.Vector3();
  private readonly yUpToCameraUp = new THREE.Quaternion();
  private static readonly Y_UP = new THREE.Vector3(0, 1, 0);

  constructor(
    private readonly host: AxisSnapHost,
    private readonly keyBindings: KeyBindings,
    // ? Shared with `BlenderControls.settings` and read on every use, so changes apply live.
    private readonly settings: SnapSettings,
  ) {
    for (const [viewName, { action }] of AxisViewSnapper.CONFIG.views) {
      this.keyBindings.on(action, () => this.snapTo(viewName));
    }
  }

  /** Starts tweening to `viewName`, keeping the current zoom distance. */
  public snapTo(viewName: AxisViewName): void {
    const view: AxisView | undefined =
      AxisViewSnapper.CONFIG.views.get(viewName);
    if (!view || !this.host.enabled) return;

    this.host.onAxisSnap();

    const { azimuthDeg, polarDeg } = view;
    const from: SphericalAngles = {
      polar: this.host.getPolarAngle(),
      azimuth: this.host.getAzimuthalAngle(),
    };
    const targetAzimuth: number = THREE.MathUtils.degToRad(azimuthDeg);
    const to: SphericalAngles = {
      polar: THREE.MathUtils.degToRad(polarDeg),
      // ? Goes the short way around, 350° to 10° turns 20° instead of 340°.
      azimuth: from.azimuth + shortestAngleDelta(from.azimuth, targetAzimuth),
    };

    this.tween = {
      from,
      to,
      distance: this.host.getDistance(),
      elapsedSeconds: 0,
    };
  }

  /** True while a snap is tweening the camera. */
  public get isActive(): boolean {
    return this.tween !== null;
  }

  /** Stops a running snap where it is, e.g. when an orbit or a walk takes over the camera. */
  public cancel(): void {
    this.tween = null;
  }

  /**
   * Advances the snap by `deltaSeconds` (the frame time the host already has) and places the
   * camera there. Call it before the host aims the camera.
   */
  public tick(deltaSeconds: number): void {
    const { tween } = this;
    if (!tween) return;

    tween.elapsedSeconds += deltaSeconds;
    const { from, to, distance, elapsedSeconds } = tween;
    const { duration } = this.settings;

    const progress: number =
      duration > 0 ? Math.min(elapsedSeconds / duration, 1) : 1;
    const eased: number = easeOutCubic(progress);

    const polar: number = THREE.MathUtils.lerp(from.polar, to.polar, eased);
    const azimuth: number = THREE.MathUtils.lerp(
      from.azimuth,
      to.azimuth,
      eased,
    );
    this.placeCamera(polar, azimuth, distance);

    if (progress === 1) this.tween = null;
  }

  public destroy(): void {
    this.tween = null;

    for (const { action } of AxisViewSnapper.CONFIG.views.values()) {
      this.keyBindings.off(action);
    }
  }

  /**
   * Puts the camera at `polar`/`azimuth` around the target, `distance` away. Same angle convention
   * as OrbitControls (`polar` from the camera's up axis, `azimuth` around it from +Z).
   */
  private placeCamera(polar: number, azimuth: number, distance: number): void {
    const { offset, yUpToCameraUp } = this;
    const { object, target } = this.host;
    const { poleMargin } = AxisViewSnapper.CONFIG;

    const safePolar: number = THREE.MathUtils.clamp(
      polar,
      poleMargin,
      Math.PI - poleMargin,
    );
    offset.setFromSphericalCoords(distance, safePolar, azimuth);

    // ? The angles are measured around +Y, a camera with another `up` gets them turned onto it.
    yUpToCameraUp.setFromUnitVectors(AxisViewSnapper.Y_UP, object.up);
    offset.applyQuaternion(yUpToCameraUp);

    object.position.copy(target).add(offset);
  }
}

export default AxisViewSnapper;
