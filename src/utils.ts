import * as THREE from "three";

/** Blender's `AXIS_DEPTH_BIAS`: past this, a direction counts as pointing straight down an axis. */
export const AXIS_ALIGNED_THRESHOLD = 0.99;

// ? |forward · worldUp| past this, the view is too close to straight up/down for `worldUp` to set its roll.
const NEAR_POLE_DOT = 0.999;

/**
 * Sets `camera.up` to what OrbitControls' `lookAt` needs to keep the current view. Orbit and walk
 * never roll, so `worldUp` (or its opposite, upside down) is enough: a camera then placed by code
 * comes out level. Near the poles `worldUp` is almost parallel to the view and can't set the roll,
 * the camera's own up keeps it exact there.
 */
export function matchUpToView(camera: THREE.Camera, worldUp: THREE.Vector3): void {
  const { quaternion, up } = camera;
  const cameraUp: THREE.Vector3 = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion);
  const forward: THREE.Vector3 = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);

  if (Math.abs(forward.dot(worldUp)) > NEAR_POLE_DOT) {
    up.copy(cameraUp);
    return;
  }

  const upSign: number = cameraUp.dot(worldUp) < 0 ? -1 : 1;
  up.copy(worldUp).multiplyScalar(upSign);
}

/** Fallback for when `blender-controls.css` isn't loaded, which defines the real default. */
export const BLENDER_VIEWPORT_COLOR = "#3f3f3f";

/** CSS variable carrying the viewport color to the stylesheet, so CSS never hardcodes it. */
export const VIEWPORT_COLOR_VARIABLE = "--bc-viewport-color";

/** Writes the viewport color on the document root, where `blender-controls.css` reads it. */
export function setViewportColorVariable(color: string): void {
  document.documentElement.style.setProperty(VIEWPORT_COLOR_VARIABLE, color);
}

/** Reads the viewport color from CSS, so a `--bc-viewport-color` override also recolors the 3D side. */
export function readViewportColorVariable(): string {
  const color: string = getComputedStyle(document.documentElement)
    .getPropertyValue(VIEWPORT_COLOR_VARIABLE)
    .trim();

  return color || BLENDER_VIEWPORT_COLOR;
}

/** Signed angle from `from` to `to` going the short way around, in `[-π, π]`. */
export function shortestAngleDelta(from: number, to: number): number {
  const twoPi: number = Math.PI * 2;

  let delta: number = (to - from) % twoPi;
  if (delta > Math.PI) delta -= twoPi;
  if (delta < -Math.PI) delta += twoPi;

  return delta;
}

/** Wraps `value` into `[0, max)`, looping back around instead of clamping. */
export function wrapValue(value: number, max: number): number {
  return ((value % max) + max) % max;
}

/** Builds an element from an HTML template literal, e.g. `htmlToElement<HTMLDivElement>(`<div class="a"></div>`)`. */
export function htmlToElement<T extends Element>(html: string): T {
  // ? A <template>'s content is inert: nothing loads or runs while parsing, and parsed <script>s never run.
  const template: HTMLTemplateElement = document.createElement("template");
  const trimmedHtml: string = html.trim();

  // ? Safeguard only: `setHTML()` also strips inline handlers (`onerror=...`) and `javascript:` URLs.
  // * Without it (Safari), inline handlers still fire once the element is in the page, so never pass user text.
  // ? Optional on purpose: the Sanitizer API isn't everywhere yet (no Safari), nor in every TS DOM lib version.
  const target: { innerHTML: string; setHTML?(html: string): void } = template;
  if (target.setHTML) {
    target.setHTML(trimmedHtml);
  } else {
    target.innerHTML = trimmedHtml;
  }

  return template.content.firstElementChild as T;
}

/** Fast start, soft landing. Same curve as GSAP's `power2.out`. */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}
