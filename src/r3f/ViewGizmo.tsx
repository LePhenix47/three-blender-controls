import { useEffect, useImperativeHandle, useState, type Ref } from "react";

import type BlenderControlsImpl from "../BlenderControls";
import ViewGizmoImpl from "../gizmo/ViewGizmo";
import { useBlenderControls } from "./use-blender-controls";

export type ViewGizmoProps = {
  ref?: Ref<ViewGizmoImpl | null>;
  /** Controls the gizmo turns. Defaults to R3F's default controls, see <BlenderControls makeDefault />. */
  controls?: BlenderControlsImpl | null;
  /** Element the gizmo is appended to, it should be positioned. Defaults to `document.body`. */
  container?: HTMLElement;
};

/**
 * `ViewGizmo` for React Three Fiber. Goes inside <Canvas>, but the gizmo itself is DOM, appended
 * to `container`. Needs `blender-controls.css`, like the vanilla one.
 */
function ViewGizmo({ ref, controls: controlsProp, container }: ViewGizmoProps) {
  const [gizmo, setGizmo] = useState<ViewGizmoImpl | null>(null);

  const controls = useBlenderControls(controlsProp);

  useImperativeHandle<ViewGizmoImpl | null, ViewGizmoImpl | null>(ref, () => gizmo, [gizmo]);

  useEffect(() => {
    if (!controls) return;

    const instance = new ViewGizmoImpl(controls, { container });
    setGizmo(instance);

    return () => {
      instance.dispose();
      setGizmo(null);
    };
  }, [controls]);

  useEffect(() => {
    if (!gizmo || !container) return;

    gizmo.setContainer(container);
  }, [gizmo, container]);

  return null;
}

export default ViewGizmo;
