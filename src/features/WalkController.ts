import * as THREE from "three";

import type KeyBindings from "../KeyBindings";
import { matchUpToView } from "../utils";
import PointerLockFeature from "./PointerLockFeature";

type WalkHost = {
  readonly object: THREE.Camera;
  readonly worldUp: THREE.Vector3;
  target: THREE.Vector3;
  readonly domElement: HTMLElement | SVGElement | null;
  enabled: boolean;
  getDistance(): number;
  update(deltaTime?: number | null): boolean;
  onWalkStart(): void;
  onWalkEnd(confirmed: boolean): void;
};

export type WalkSettings = {
  speed: number; // ? Units per second, speed up/down keys change it too
  speedStep: number; // ? Each speed up/down multiplies/divides the speed by this
  lookSensitivity: number; // ? Radians per pixel
  boostFactor: number; // ? Holding Shift multiplies the speed by this, holding Alt divides it
};

/**
 * Blender's Walk mode (Shift+F): mouselook + WASD (E/Q up/down, Shift fast, Alt slow) under pointer lock. Left click keeps the new
 * position, right click goes back. While active, the host calls `tick()` instead of orbiting.
 */
class WalkController extends PointerLockFeature {
  public static readonly CONFIG = {
    // ? Blender also steps the speed by 1.1 per press.
    // ? boostFactor: Blender's Walk Speed Factor preference, 5 by default.
    defaults: {
      speed: 4,
      speedStep: 1.1,
      lookSensitivity: 0.0025,
      boostFactor: 5,
    } satisfies WalkSettings,
    // ? Blender's walk limits (WALK_TOP_LIMIT/WALK_BOTTOM_LIMIT): how far the view can tilt up/down.
    topLimit: THREE.MathUtils.degToRad(85),
    bottomLimit: THREE.MathUtils.degToRad(-80),
  } as const;

  private static readonly LOCAL_RIGHT = new THREE.Vector3(1, 0, 0);

  private active = false;
  private isLockPending = false;

  // ? Saved on entry, to restore on cancel and to place the orbit target on confirm.
  private readonly preWalkPosition = new THREE.Vector3();
  private readonly preWalkQuaternion = new THREE.Quaternion();
  private preWalkDistance = 0;
  // ? Esc, focus loss and the toggle key don't click, they keep the position like a left click.
  private keepWalkedPosition = true;

  // ? One controller per walk, aborting it removes both walk listeners at once.
  private walkAbortController: AbortController | null = null;

  public get isActive(): boolean {
    return this.active;
  }

  protected get domElement(): HTMLElement | SVGElement | null {
    return this.host.domElement;
  }

  private get camera(): THREE.Camera {
    return this.host.object;
  }

  constructor(
    private readonly host: WalkHost,
    private readonly keyBindings: KeyBindings,
    // ? Shared with `BlenderControls.settings` and read on every use, so changes apply live.
    private readonly settings: WalkSettings,
  ) {
    super();

    this.keyBindings.on("toggleWalk", this.onToggleWalk);
    this.keyBindings.on("walkSpeedUp", this.onWalkSpeedUp);
    this.keyBindings.on("walkSpeedDown", this.onWalkSpeedDown);
  }

  private onToggleWalk = (): void => {
    if (!this.domElement) return;

    if (this.active) {
      document.exitPointerLock();
      return;
    }

    if (!this.host.enabled) return;

    // ? The browser can refuse the lock (no recent user gesture, Firefox cooldown after Esc).
    // ? Walk only starts once the lock is confirmed, so a refusal changes nothing.
    this.isLockPending = true;
    this.requestLock(() => {
      this.isLockPending = false;
    });
  };

  private onWalkSpeedUp = (): void => {
    if (!this.active) return;

    // ? Kept from one walk to the next like Blender.
    this.settings.speed *= this.settings.speedStep;
  };

  private onWalkSpeedDown = (): void => {
    if (!this.active) return;

    this.settings.speed /= this.settings.speedStep;
  };

  /**
   * Blender's walk mouselook: left/right turns around the world's up, up/down around the camera's
   * own right axis. Nothing levels the view, so an upside-down camera stays upside down.
   */
  private onPointerMove = ({ movementX, movementY }: PointerEvent): void => {
    const { topLimit, bottomLimit } = WalkController.CONFIG;
    const { LOCAL_RIGHT } = WalkController;
    const { worldUp } = this.host;
    const { lookSensitivity } = this.settings;
    const { quaternion } = this.camera;

    // ? Upside down, turning the other way keeps the view following the mouse on screen.
    const cameraUp: THREE.Vector3 = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion);
    const yawSign: number = cameraUp.dot(worldUp) < 0 ? 1 : -1;
    quaternion.premultiply(
      new THREE.Quaternion().setFromAxisAngle(worldUp, yawSign * movementX * lookSensitivity),
    );

    // ? Like Blender, the limit only blocks tilting further past it, it never pulls the view back.
    const pitch: number = -movementY * lookSensitivity;
    const forward: THREE.Vector3 = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
    const elevation: number = Math.asin(THREE.MathUtils.clamp(forward.dot(worldUp), -1, 1));
    const isPastLimit: boolean =
      (elevation > topLimit && pitch > 0) || (elevation < bottomLimit && pitch < 0);
    if (isPastLimit) return;

    quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(LOCAL_RIGHT, pitch));
  };

  /** Left click confirms, right click cancels, middle click does nothing (Blender's convention). */
  private onPointerDown = (event: PointerEvent): void => {
    const { button } = event;
    if (button === THREE.MOUSE.MIDDLE) return;

    event.preventDefault();
    this.keepWalkedPosition = button === THREE.MOUSE.LEFT;
    document.exitPointerLock();
  };

  // ? Alt is the slow modifier here, but a lone Alt press focuses the browser's menu bar.
  private onAltKey = (event: KeyboardEvent): void => {
    if (event.key === "Alt") event.preventDefault();
  };

  protected onPointerLockAcquired(): void {
    if (this.isLockPending) this.enterWalk();
    this.isLockPending = false;
  }

  protected onPointerLockReleased(): void {
    if (this.active) this.exitWalk();
  }

  /** Saves where the camera is and how it's turned, then starts listening to the mouse. */
  private enterWalk(): void {
    this.active = true;
    // ? Also stops OrbitControls' own pointerdown, which calls `setPointerCapture` and throws while locked.
    this.host.enabled = false;

    this.preWalkPosition.copy(this.camera.position);
    this.preWalkQuaternion.copy(this.camera.quaternion);
    this.preWalkDistance = this.host.getDistance();
    this.keepWalkedPosition = true;

    this.walkAbortController = new AbortController();
    const { signal } = this.walkAbortController;
    document.addEventListener("pointermove", this.onPointerMove, { signal });
    document.addEventListener("pointerdown", this.onPointerDown, { signal });
    document.addEventListener("keydown", this.onAltKey, { signal });
    document.addEventListener("keyup", this.onAltKey, { signal });

    this.host.onWalkStart();
  }

  /** Stops listening, then either keeps the walked-to position or puts the camera back. */
  private exitWalk(): void {
    this.active = false;
    this.host.enabled = true;
    this.walkAbortController?.abort();
    this.walkAbortController = null;

    if (!this.keepWalkedPosition) {
      this.camera.position.copy(this.preWalkPosition);
      this.camera.quaternion.copy(this.preWalkQuaternion);
      // ? `lookAt` in the update below must keep the restored view, upside down included.
      matchUpToView(this.camera, this.host.worldUp);
      this.host.update();
      this.host.onWalkEnd(false);
      return;
    }

    // ? Moves the orbit target in front of the camera, or the next orbit would jump back to the old one.
    const forward: THREE.Vector3 = new THREE.Vector3(0, 0, -1).applyQuaternion(
      this.camera.quaternion,
    );
    this.host.target
      .copy(this.camera.position)
      .addScaledVector(forward, this.preWalkDistance);
    matchUpToView(this.camera, this.host.worldUp);
    this.host.update();
    this.host.onWalkEnd(true);
  }

  /** Moves the camera with the held movement keys, call it every frame while `isActive`. */
  public tick(deltaSeconds: number): void {
    const { keyBindings } = this;
    const { worldUp } = this.host;
    const { quaternion } = this.camera;

    const isMovingForward: boolean = keyBindings.isHeld(
      "moveForward",
    );
    const isMovingBack: boolean = keyBindings.isHeld("moveBack");
    const isMovingRight: boolean = keyBindings.isHeld("moveRight");
    const isMovingLeft: boolean = keyBindings.isHeld("moveLeft");
    const isMovingUp: boolean = keyBindings.isHeld("moveUp");
    const isMovingDown: boolean = keyBindings.isHeld("moveDown");

    // ? Forward follows the pitch too (looking up and walking forward climbs), strafing stays level.
    const forward: THREE.Vector3 = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
    const right: THREE.Vector3 = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(quaternion)
      .projectOnPlane(worldUp)
      .normalize();

    const moveDirection = new THREE.Vector3();
    if (isMovingForward) moveDirection.add(forward);
    if (isMovingBack) moveDirection.sub(forward);
    if (isMovingRight) moveDirection.add(right);
    if (isMovingLeft) moveDirection.sub(right);
    // ? Like Blender's E/Q: straight along the world's up, whatever the view's pitch.
    if (isMovingUp) moveDirection.add(worldUp);
    if (isMovingDown) moveDirection.sub(worldUp);

    // ? No key held, or opposite keys cancelling out.
    if (moveDirection.lengthSq() === 0) return;

    moveDirection.normalize().multiplyScalar(this.getBoostedSpeed() * deltaSeconds);
    this.camera.position.add(moveDirection);
  }

  /** The walk speed, multiplied while Shift is held and divided while Alt is (Blender's fast/slow). */
  private getBoostedSpeed(): number {
    const { keyBindings } = this;
    const { speed, boostFactor } = this.settings;

    const isFast: boolean = keyBindings.isModifierHeld("Shift");
    const isSlow: boolean = keyBindings.isModifierHeld("Alt");
    // ? Neither held, or both cancelling out.
    if (isFast === isSlow) return speed;

    return isFast ? speed * boostFactor : speed / boostFactor;
  }

  public override destroy(): void {
    super.destroy();
    this.walkAbortController?.abort();
    this.keyBindings.off("toggleWalk");
    this.keyBindings.off("walkSpeedUp");
    this.keyBindings.off("walkSpeedDown");
  }
}

export default WalkController;
