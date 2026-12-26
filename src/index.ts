export { default as BlenderControls } from "./BlenderControls";
export type {
  BlenderControlsEventMap,
  BlenderControlsOptions,
  BlenderControlsSettings,
} from "./BlenderControls";
export type { SnapSettings } from "./features/AxisViewSnapper";
export type { DragSettings } from "./features/MiddleDragNavigator";

export { DEFAULT_BINDINGS, isBlenderAction } from "./KeyBindings";
export type { BlenderAction, Bindings } from "./KeyBindings";

export type { WalkSettings } from "./features/WalkController";

export {
  CURSOR_IMAGES,
  detectPlatform,
  resolveCursorImage,
} from "./cursor/cursor-images";
export type {
  CursorImage,
  CursorImageSource,
  Platform,
} from "./cursor/cursor-images";
export type { VirtualCursorOption } from "./cursor/CursorSwitch";

export { default as ViewGizmo } from "./gizmo/ViewGizmo";
export type { ViewGizmoOptions } from "./gizmo/ViewGizmo";
export {
  GIZMO_AXES,
  projectGizmoAxes,
  resolveGizmoClick,
} from "./gizmo/gizmo-axes";
export type {
  GizmoAxis,
  GizmoAxisId,
  ProjectedGizmoAxis,
} from "./gizmo/gizmo-axes";

export { default as BlenderGrid } from "./scene/BlenderGrid";
export type { BlenderGridOptions, GridSideViewLayering } from "./scene/BlenderGrid";
export { default as BlenderAxes } from "./scene/BlenderAxes";
export type { AxisName, BlenderAxesOptions } from "./scene/BlenderAxes";

export { default as BlenderFog } from "./scene/BlenderFog";
export type { BlenderFogOptions, FogFalloff } from "./scene/BlenderFog";
export { default as BlenderViewport } from "./scene/BlenderViewport";
export type { BlenderViewportOptions } from "./scene/BlenderViewport";

export { AXIS_ALIGNED_THRESHOLD, readViewportColorVariable } from "./utils";
export type {
  AxisViewName,
  SideViewAxis,
  ViewGizmoHandle,
  VirtualCursorHandle,
} from "./types";
