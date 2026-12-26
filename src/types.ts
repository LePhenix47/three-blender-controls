import type * as THREE from "three";

/** One of the six views looking down a world axis, like Blender's numpad views. */
export type AxisViewName = "front" | "back" | "right" | "left" | "top" | "bottom";

/** World axis an orthographic axis view looks along (front/back = z, left/right = x, top/bottom = y). */
export type SideViewAxis = "x" | "y" | "z";

/** Anything that follows the camera's orientation every frame, e.g. a view gizmo. */
export type ViewGizmoHandle = {
  setOrientation(cameraQuaternion: THREE.Quaternion): void;
};

/** Anything that stands in for the OS cursor while pointer lock hides it. Coordinates are viewport pixels. */
export type VirtualCursorHandle = {
  show(x: number, y: number): void;
  hide(): void;
  setPosition(x: number, y: number): void;
};
