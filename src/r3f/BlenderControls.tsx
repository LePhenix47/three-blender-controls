import { useEffect, useImperativeHandle, useState, type Ref } from "react";

import type * as THREE from "three";
import { useFrame, useThree, type ThreeElement } from "@react-three/fiber";

import BlenderControlsImpl, {
  type BlenderControlsEventMap,
  type BlenderControlsOptions,
} from "../BlenderControls";
import { isOrthographicCamera, isPerspectiveCamera } from "../utils";

type ProjectionCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

// ? OrbitControls' own properties (`minDistance`, `target`, `enableDamping`...), set on the instance by <primitive>.
type OrbitControlsProps = Omit<
  ThreeElement<typeof BlenderControlsImpl>,
  "ref" | "args" | "object" | "settings" | "attach"
>;

export type BlenderControlsProps = OrbitControlsProps &
  BlenderControlsOptions & {
    ref?: Ref<BlenderControlsImpl | null>;
    /** Registers the controls as R3F's default controls (`useThree(({ controls }) => controls)`), like drei's controls. */
    makeDefault?: boolean;
    onProjectionChange?: (event: BlenderControlsEventMap["projectionchange"]) => void;
    onSideViewChange?: (event: BlenderControlsEventMap["sideviewchange"]) => void;
    onWalkStart?: (event: BlenderControlsEventMap["walkstart"]) => void;
    onWalkEnd?: (event: BlenderControlsEventMap["walkend"]) => void;
  };

function isProjectionCamera(camera: THREE.Camera): camera is ProjectionCamera {
  return isPerspectiveCamera(camera) || isOrthographicCamera(camera);
}

/**
 * `BlenderControls` for React Three Fiber. Drives R3F's camera: it starts from the default camera
 * (the <Canvas> one, or a drei camera with `makeDefault`) and hands R3F the other one on Numpad 5.
 * Props work like the vanilla options, plus OrbitControls' own properties.
 */
function BlenderControls({
  ref,
  makeDefault = false,
  bindings,
  snap,
  walk,
  drag,
  autoPerspective,
  manageProjection,
  orthographicCamera,
  perspectiveCamera,
  virtualCursor,
  onProjectionChange,
  onSideViewChange,
  onWalkStart,
  onWalkEnd,
  ...orbitProps
}: BlenderControlsProps) {
  const [controls, setControls] = useState<BlenderControlsImpl | null>(null);

  const domElement = useThree(({ gl }) => gl.domElement);
  const size = useThree(({ size }) => size);
  const get = useThree(({ get }) => get);
  const set = useThree(({ set }) => set);

  // ? A cursor option compared by value, an inline `{ src }` object would be new on every render.
  const virtualCursorKey: unknown =
    typeof virtualCursor === "object"
      ? "element" in virtualCursor
        ? virtualCursor.element
        : JSON.stringify(virtualCursor.src)
      : virtualCursor;

  useImperativeHandle<BlenderControlsImpl | null, BlenderControlsImpl | null>(ref, () => controls, [controls]);

  // ? Only the options that can't change on a live instance recreate it, the others apply below.
  useEffect(() => {
    // ? Read once: the camera swap updates R3F's camera, which must not recreate the controls.
    const { camera: startCamera } = get();

    const instance = new BlenderControlsImpl(startCamera, domElement, {
      bindings,
      snap,
      walk,
      drag,
      autoPerspective,
      manageProjection,
      orthographicCamera,
      perspectiveCamera,
      virtualCursor,
    });

    // ? R3F resizes the active ortho camera's frustum in pixels on resize, the lib fits it itself.
    const { orthographicCamera: managedOrthographic } = instance;
    if (managedOrthographic) Object.assign(managedOrthographic, { manual: true });

    setControls(instance);

    return () => {
      // ? Leaves R3F on the camera it started with, not on the ortho one.
      if (get().camera !== startCamera) set({ camera: startCamera });

      instance.dispose();
      setControls(null);
    };
  }, [domElement, manageProjection, orthographicCamera, perspectiveCamera]);

  // ? Settings are read live by the features, so they apply on every render without recreating anything.
  useEffect(() => {
    if (!controls) return;

    const { settings } = controls;
    Object.assign(settings.snap, snap);
    Object.assign(settings.walk, walk);
    Object.assign(settings.drag, drag);
    if (autoPerspective !== undefined) settings.autoPerspective = autoPerspective;
    if (bindings) controls.setBindings(bindings);
  });

  useEffect(() => {
    if (!controls || virtualCursor === undefined) return;

    controls.setVirtualCursor(virtualCursor);
  }, [controls, virtualCursorKey]);

  // ? R3F only resizes its active camera: in ortho the perspective one would keep its old aspect,
  // ? and the ortho frustum follows that aspect.
  useEffect(() => {
    const perspective = controls?.perspectiveCamera;
    if (!perspective) return;

    const { width, height } = size;
    perspective.aspect = width / height;
    perspective.updateProjectionMatrix();
  }, [controls, size]);

  // ? R3F renders with its own camera, so it follows the lib's swap. Without `manageProjection` the
  // ? event is only a request and the camera stays the same.
  useEffect(() => {
    if (!controls) return;

    const syncCamera = (): void => {
      const { camera } = controls;
      if (isProjectionCamera(camera) && get().camera !== camera) set({ camera });
    };

    controls.addEventListener("projectionchange", syncCamera);

    return () => {
      controls.removeEventListener("projectionchange", syncCamera);
    };
  }, [controls, get, set]);

  useEffect(() => {
    if (!controls || !makeDefault) return;

    const { controls: previousControls } = get();
    set({ controls });

    return () => {
      set({ controls: previousControls });
    };
  }, [controls, makeDefault, get, set]);

  useEffect(() => {
    if (!controls) return;

    if (onProjectionChange) controls.addEventListener("projectionchange", onProjectionChange);
    if (onSideViewChange) controls.addEventListener("sideviewchange", onSideViewChange);
    if (onWalkStart) controls.addEventListener("walkstart", onWalkStart);
    if (onWalkEnd) controls.addEventListener("walkend", onWalkEnd);

    return () => {
      if (onProjectionChange) controls.removeEventListener("projectionchange", onProjectionChange);
      if (onSideViewChange) controls.removeEventListener("sideviewchange", onSideViewChange);
      if (onWalkStart) controls.removeEventListener("walkstart", onWalkStart);
      if (onWalkEnd) controls.removeEventListener("walkend", onWalkEnd);
    };
  }, [controls, onProjectionChange, onSideViewChange, onWalkStart, onWalkEnd]);

  // ? Negative priority: runs before R3F renders, without taking over the render loop. drei's controls do the same.
  useFrame((_, delta) => {
    controls?.update(delta);
  }, -1);

  if (!controls) return null;

  return <primitive object={controls} {...orbitProps} />;
}

export default BlenderControls;
