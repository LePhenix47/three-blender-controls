import { useEffect, useImperativeHandle, useState, type Ref } from "react";

import type * as THREE from "three";
import { useThree } from "@react-three/fiber";

import type BlenderControlsImpl from "../BlenderControls";
import BlenderViewportImpl, { type BlenderViewportOptions } from "../scene/BlenderViewport";
import { useBlenderControls } from "./use-blender-controls";

type Vector3Tuple = readonly [number, number, number];

export type BlenderViewportProps = BlenderViewportOptions & {
  ref?: Ref<BlenderViewportImpl | null>;
  /** Controls to follow. Defaults to R3F's default controls, see <BlenderControls makeDefault />. */
  controls?: BlenderControlsImpl | null;
  /** Origin of the grid and axes, e.g. a floor's height. Same as `viewport.setPosition`. */
  position?: Vector3Tuple;
};

/**
 * `BlenderViewport` for React Three Fiber: Blender's background, grid, axes and mist in R3F's
 * scene. Needs <BlenderControls> (with `makeDefault`, or passed as `controls`). Props work like the
 * vanilla options and apply live, except `fog={false}` and `axes.lineLength`, which recreate it.
 */
function BlenderViewport({
  ref,
  controls: controlsProp,
  backgroundColor,
  gridLift,
  axesLift,
  grid,
  axes,
  fog,
  position,
}: BlenderViewportProps) {
  const [viewport, setViewport] = useState<BlenderViewportImpl | null>(null);

  const scene = useThree(({ scene }) => scene);
  const gl = useThree(({ gl }) => gl);
  const controls = useBlenderControls(controlsProp);

  const hasFog: boolean = fog !== false;
  const fogOptions = fog || undefined;

  useImperativeHandle<BlenderViewportImpl | null, BlenderViewportImpl | null>(ref, () => viewport, [viewport]);

  // ? Only what a live viewport can't change recreates it, the rest applies in the effects below.
  useEffect(() => {
    if (!controls) return;

    const instance = new BlenderViewportImpl(
      { scene, controls, renderer: gl },
      { backgroundColor, gridLift, axesLift, grid, axes, fog },
    );
    setViewport(instance);

    return () => {
      instance.dispose();
      setViewport(null);
    };
  }, [scene, gl, controls, hasFog, axes?.lineLength]);

  useEffect(() => {
    if (!viewport || backgroundColor === undefined) return;

    viewport.setBackgroundColor(backgroundColor);
  }, [viewport, backgroundColor]);

  useEffect(() => {
    if (!viewport) return;

    if (gridLift !== undefined) viewport.gridLift = gridLift;
    if (axesLift !== undefined) viewport.axesLift = axesLift;
  }, [viewport, gridLift, axesLift]);

  const [x = 0, y = 0, z = 0] = position ?? [];
  useEffect(() => {
    viewport?.setPosition({ x, y, z } satisfies THREE.Vector3Like);
  }, [viewport, x, y, z]);

  useEffect(() => {
    if (!viewport || !grid) return;

    const { colorSmall, colorBig, sideViewLayering } = grid;
    if (colorSmall !== undefined) viewport.grid.setSmallColor(colorSmall);
    if (colorBig !== undefined) viewport.grid.setBigColor(colorBig);
    if (sideViewLayering !== undefined) viewport.setSideViewLayering(sideViewLayering);
  }, [viewport, grid?.colorSmall, grid?.colorBig, grid?.sideViewLayering]);

  useEffect(() => {
    if (!viewport || !axes) return;

    const { axes: viewportAxes } = viewport;
    const { colorX, colorY, colorZ, depthTest, fadeDistanceMultiplier, visibleAxes } = axes;
    if (colorX !== undefined) viewportAxes.setAxisColor("x", colorX);
    if (colorY !== undefined) viewportAxes.setAxisColor("y", colorY);
    if (colorZ !== undefined) viewportAxes.setAxisColor("z", colorZ);
    if (depthTest !== undefined) viewportAxes.setDepthTest(depthTest);
    if (fadeDistanceMultiplier !== undefined) {
      viewportAxes.fadeDistanceMultiplier = fadeDistanceMultiplier;
    }
    if (visibleAxes?.x !== undefined) viewportAxes.setAxisVisible("x", visibleAxes.x);
    if (visibleAxes?.y !== undefined) viewportAxes.setAxisVisible("y", visibleAxes.y);
    if (visibleAxes?.z !== undefined) viewportAxes.setAxisVisible("z", visibleAxes.z);
  }, [
    viewport,
    axes?.colorX,
    axes?.colorY,
    axes?.colorZ,
    axes?.depthTest,
    axes?.fadeDistanceMultiplier,
    axes?.visibleAxes?.x,
    axes?.visibleAxes?.y,
    axes?.visibleAxes?.z,
  ]);

  useEffect(() => {
    const viewportFog = viewport?.fog;
    if (!viewportFog || !fogOptions) return;

    const { color, start, depth, falloff } = fogOptions;
    if (color !== undefined) viewportFog.color.set(color);
    if (start !== undefined) viewportFog.setStart(start);
    if (depth !== undefined) viewportFog.setDepth(depth);
    if (falloff !== undefined) viewportFog.setFalloff(falloff);
  }, [viewport, fogOptions?.color, fogOptions?.start, fogOptions?.depth, fogOptions?.falloff]);

  // ? Its grid and axes are added to the scene by the instance, nothing to render here.
  return null;
}

export default BlenderViewport;
