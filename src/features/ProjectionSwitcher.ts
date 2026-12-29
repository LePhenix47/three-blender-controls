import * as THREE from "three";
import { isOrthographicCamera, isPerspectiveCamera } from "../utils";

type ProjectionCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

/** Cameras the app brings itself. The missing one is created with the main camera's near/far. */
export type ProjectionCameras = Partial<{
  perspectiveCamera: THREE.PerspectiveCamera;
  orthographicCamera: THREE.OrthographicCamera;
}>;

/**
 * Blender's Numpad 5 without any work on the app's side: keeps a perspective and an orthographic
 * camera, and swaps between them so the view looks the same size at the moment of switching.
 * Created by `BlenderControls` when `manageProjection` is on.
 */
class ProjectionSwitcher {
  public static readonly CONFIG = {
    // ? Only used when the app starts with an orthographic camera and no fov exists yet. three's default.
    fallbackFov: 50,
  } as const;

  public readonly perspective: THREE.PerspectiveCamera;
  public readonly orthographic: THREE.OrthographicCamera;

  // ? Only an ortho camera created here gets its near/far moved, one the app brought keeps its own.
  public readonly ownsOrthographic: boolean;

  /**
   * `camera` is the one the app starts with. Its counterpart is the one passed in if any, else it
   * gets created here with the same near/far.
   */
  constructor(
    camera: ProjectionCamera,
    { perspectiveCamera, orthographicCamera }: ProjectionCameras = {},
  ) {
    const { near, far } = camera;

    if (isPerspectiveCamera(camera)) {
      this.perspective = camera;
      this.orthographic =
        orthographicCamera ?? new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);
      this.ownsOrthographic = !orthographicCamera;
      return;
    }

    const { left, right, top, bottom } = camera;
    const aspect: number = (right - left) / (top - bottom);
    const { fallbackFov } = ProjectionSwitcher.CONFIG;

    this.orthographic = camera;
    this.ownsOrthographic = false;
    this.perspective =
      perspectiveCamera ?? new THREE.PerspectiveCamera(fallbackFov, aspect, near, far);
  }

  /**
   * Returns the camera for `isPerspective`, placed where `current` is. An ortho camera gets the
   * frustum the perspective one shows at `distance`, so nothing jumps in size.
   */
  public switchTo(
    isPerspective: boolean,
    current: THREE.Camera,
    distance: number,
  ): ProjectionCamera {
    const next: ProjectionCamera = isPerspective ? this.perspective : this.orthographic;

    next.position.copy(current.position);
    next.quaternion.copy(current.quaternion);
    // ? Carries an upside-down orbit over, the next `lookAt` would level the view otherwise.
    next.up.copy(current.up);

    if (isOrthographicCamera(next)) this.fitOrthographic(distance);
    next.updateProjectionMatrix();

    return next;
  }

  /**
   * Keeps the ortho camera in step with the view, call it every frame:
   * - its width follows the perspective camera's aspect, which the app's usual resize code
   *   (`camera.aspect = ...`) already updates;
   * - its clip range is centered on the target (`distance` ahead), reaching the perspective `far`
   *   on each side, and grows with the zoom-out like the visible area. Like Blender, nothing near
   *   the target gets clipped, and the grid's fade is symmetric around it. Only for an ortho
   *   camera created here, yours keeps its near/far.
   */
  public syncOrthographic(distance: number): void {
    const { orthographic } = this;
    const { aspect, far: reach } = this.perspective;
    const { top: halfHeight, zoom } = orthographic;

    const halfWidth: number = halfHeight * aspect;
    const { ownsOrthographic } = this;
    const near: number = ownsOrthographic ? distance - reach / zoom : orthographic.near;
    const far: number = ownsOrthographic ? distance + reach / zoom : orthographic.far;
    if (orthographic.right === halfWidth && orthographic.near === near && orthographic.far === far) {
      return;
    }

    orthographic.left = -halfWidth;
    orthographic.right = halfWidth;
    orthographic.near = near;
    orthographic.far = far;
    orthographic.updateProjectionMatrix();
  }

  /** Refits the ortho frustum to `distance` with a zoom of 1, clip range included. */
  public refitOrthographic(distance: number): void {
    this.fitOrthographic(distance);
    this.syncOrthographic(distance);
    // ? `syncOrthographic` skips the update when width and clip range match, the height still changed.
    this.orthographic.updateProjectionMatrix();
  }

  /** Half the height the perspective camera sees at `distance`: `distance × tan(fov / 2)`. */
  private fitOrthographic(distance: number): void {
    const { orthographic } = this;
    const { fov, aspect } = this.perspective;

    const halfHeight: number = distance * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const halfWidth: number = halfHeight * aspect;

    orthographic.left = -halfWidth;
    orthographic.right = halfWidth;
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
    // ? A zoom left from an earlier ortho session would shrink the fitted frustum.
    orthographic.zoom = 1;
  }
}

export default ProjectionSwitcher;
