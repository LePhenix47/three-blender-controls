// ? React Three Fiber components: `three-blender-controls/r3f`. A separate entry, so vanilla apps never load React.

export { default as BlenderControls } from "./BlenderControls";
export type { BlenderControlsProps } from "./BlenderControls";

export { default as BlenderViewport } from "./BlenderViewport";
export type { BlenderViewportProps } from "./BlenderViewport";

export { default as ViewGizmo } from "./ViewGizmo";
export type { ViewGizmoProps } from "./ViewGizmo";

export { useBlenderControls } from "./use-blender-controls";

/*
  ? The classes behind the components, named like drei's `OrbitControlsImpl`: their names clash
  ? with the components'. Same classes as the main entry's (both entries share one chunk), for
  ? typing refs or reading `CONFIG` defaults without importing from two paths.
*/
export { default as BlenderControlsImpl } from "../BlenderControls";
export { default as BlenderViewportImpl } from "../scene/BlenderViewport";
export { default as ViewGizmoImpl } from "../gizmo/ViewGizmo";
