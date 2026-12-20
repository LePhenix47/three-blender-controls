import * as THREE from "three";

import type { AxisViewName } from "../types";
import { AXIS_ALIGNED_THRESHOLD } from "../utils";

export type GizmoAxisId = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";

export type GizmoAxis = {
  readonly id: GizmoAxisId;
  readonly axis: "x" | "y" | "z";
  readonly direction: THREE.Vector3;
  /** View a click on this bubble snaps to. */
  readonly view: AxisViewName;
  readonly isPositive: boolean;
};

/** A gizmo axis seen from the camera: `x`/`y` on screen (y up), `z` toward the viewer, all in [-1, 1]. */
export type ProjectedGizmoAxis = {
  readonly gizmoAxis: GizmoAxis;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Points straight at the camera, the view is aligned to this axis. */
  readonly isFacing: boolean;
  /** Points straight away, its bubble hides behind the facing one. */
  readonly isBehind: boolean;
};

// ? Clicking a bubble looks *from* that axis toward the origin, like Blender, so +Z is the front view.
export const GIZMO_AXES: readonly GizmoAxis[] = [
  { id: "+x", axis: "x", direction: new THREE.Vector3(1, 0, 0), view: "right", isPositive: true },
  { id: "-x", axis: "x", direction: new THREE.Vector3(-1, 0, 0), view: "left", isPositive: false },
  { id: "+y", axis: "y", direction: new THREE.Vector3(0, 1, 0), view: "top", isPositive: true },
  { id: "-y", axis: "y", direction: new THREE.Vector3(0, -1, 0), view: "bottom", isPositive: false },
  { id: "+z", axis: "z", direction: new THREE.Vector3(0, 0, 1), view: "front", isPositive: true },
  { id: "-z", axis: "z", direction: new THREE.Vector3(0, 0, -1), view: "back", isPositive: false },
];

const inverseCameraRotation = new THREE.Quaternion();
const viewDirection = new THREE.Vector3();

/** Each gizmo axis as the camera sees it, for drawing the gizmo. */
export function projectGizmoAxes(cameraQuaternion: THREE.Quaternion): ProjectedGizmoAxis[] {
  inverseCameraRotation.copy(cameraQuaternion).invert();

  return GIZMO_AXES.map((gizmoAxis) => {
    const { x, y, z } = viewDirection
      .copy(gizmoAxis.direction)
      .applyQuaternion(inverseCameraRotation);

    return {
      gizmoAxis,
      x,
      y,
      z,
      isFacing: z > AXIS_ALIGNED_THRESHOLD,
      isBehind: z < -AXIS_ALIGNED_THRESHOLD,
    };
  });
}

/** View a click on `clicked` snaps to. Re-clicking the axis the view faces flips to its opposite, like Blender. */
export function resolveGizmoClick(
  clicked: GizmoAxis,
  facingId: GizmoAxisId | null,
): AxisViewName {
  const { id, axis, isPositive, view } = clicked;
  if (id !== facingId) return view;

  const opposite: GizmoAxis | undefined = GIZMO_AXES.find(
    (other) => other.axis === axis && other.isPositive !== isPositive,
  );

  return opposite?.view ?? view;
}
