import * as THREE from "three";

import type BlenderControls from "../BlenderControls";
import type { SideViewAxis } from "../types";
import { readViewportColorVariable, setViewportColorVariable } from "../utils";
import BlenderAxes from "./BlenderAxes";
import type { BlenderAxesOptions } from "./BlenderAxes";
import BlenderFog from "./BlenderFog";
import type { BlenderFogOptions } from "./BlenderFog";
import BlenderGrid from "./BlenderGrid";
import type { BlenderGridOptions, GridSideViewLayering } from "./BlenderGrid";

type ViewportTargets = {
  scene: THREE.Scene;
  controls: BlenderControls;
  /** Gets Blender's background as clear color. Leave it out to keep your own. */
  renderer?: { setClearColor(color: THREE.ColorRepresentation): void };
};

export type BlenderViewportOptions = Partial<{
  /** Defaults to the `--bc-viewport-color` CSS variable, so it matches the gizmo. */
  backgroundColor: string;
  /** Raises the grid above `setPosition`'s height, so it doesn't z-fight a floor there. */
  gridLift: number;
  /** Raises the axes above `setPosition`'s height, so they don't z-fight the grid. */
  axesLift: number;
  grid: BlenderGridOptions;
  axes: BlenderAxesOptions;
  /** `false` leaves `scene.fog` alone, e.g. when the app owns its fog. */
  fog: BlenderFogOptions | false;
}>;

/**
 * Makes a scene look like Blender's viewport: background, grid, colored axes and mist. Keeps the
 * grid and axes in sync with the controls by itself (fades, ortho side views), on each `controls.update()`.
 */
class BlenderViewport {
  public static readonly CONFIG = {
    defaults: { gridLift: 0.01, axesLift: 0.02 },
  } as const;

  private gridLiftValue: number;
  private axesLiftValue: number;
  // ? Last `setPosition` point, so a lift change can move the grid or axes right away.
  private readonly origin = new THREE.Vector3();

  /** How far the grid sits above `setPosition`'s height. Applies right away. */
  public get gridLift(): number {
    return this.gridLiftValue;
  }

  public set gridLift(lift: number) {
    this.gridLiftValue = lift;
    this.setPosition(this.origin);
  }

  /** How far the axes sit above `setPosition`'s height. Applies right away. */
  public get axesLift(): number {
    return this.axesLiftValue;
  }

  public set axesLift(lift: number) {
    this.axesLiftValue = lift;
    this.setPosition(this.origin);
  }

  public readonly grid: BlenderGrid;
  public readonly axes: BlenderAxes;
  /** `null` when the `fog` option was `false`. */
  public readonly fog: BlenderFog | null;

  private readonly scene: THREE.Scene;
  private readonly controls: BlenderControls;
  private readonly renderer: ViewportTargets["renderer"] | null;

  constructor(
    { scene, controls, renderer }: ViewportTargets,
    options: BlenderViewportOptions = {},
  ) {
    const { defaults } = BlenderViewport.CONFIG;
    const {
      backgroundColor = readViewportColorVariable(),
      gridLift = defaults.gridLift,
      axesLift = defaults.axesLift,
      grid,
      axes,
      fog,
    } = options;

    // ? Backing fields: the setters move the grid and axes, which don't exist yet.
    this.gridLiftValue = gridLift;
    this.axesLiftValue = axesLift;

    this.scene = scene;
    this.controls = controls;
    this.renderer = renderer ?? null;

    this.grid = new BlenderGrid(grid);
    this.axes = new BlenderAxes(axes);
    // ? The axes lie on the grid's center lines, so they share its layering in axis views.
    this.axes.setSideViewLayering(
      grid?.sideViewLayering ?? BlenderGrid.CONFIG.defaults.sideViewLayering,
    );
    this.fog = BlenderViewport.createFog(fog, backgroundColor);

    this.scene.add(this.grid, this.axes);
    if (this.fog) this.scene.fog = this.fog;
    this.setBackgroundColor(backgroundColor);
    this.setPosition({ x: 0, y: 0, z: 0 });

    this.controls.addEventListener("sideviewchange", this.onSideViewChange);
    this.controls.addEventListener("update", this.onControlsUpdate);
  }

  /**
   * Sets the renderer's clear color (if a renderer was given) and the `--bc-viewport-color` CSS
   * variable, so the gizmo fades toward the same color. The fog keeps its own color.
   */
  public setBackgroundColor(color: string): void {
    this.renderer?.setClearColor(color);
    setViewportColorVariable(color);
  }

  /** Changes how the grid and the axes sit against objects in ortho axis views. */
  public setSideViewLayering(layering: GridSideViewLayering): void {
    this.grid.setSideViewLayering(layering);
    this.axes.setSideViewLayering(layering);
  }

  /** Moves the grid and axes origin, e.g. onto a floor. */
  public setPosition({ x, y, z }: THREE.Vector3Like): void {
    const { gridLiftValue, axesLiftValue } = this;

    this.origin.set(x, y, z);
    this.grid.position.set(x, y + gridLiftValue, z);
    this.axes.position.set(x, y + axesLiftValue, z);
  }


  public dispose(): void {
    this.controls.removeEventListener("sideviewchange", this.onSideViewChange);
    this.controls.removeEventListener("update", this.onControlsUpdate);

    this.scene.remove(this.grid, this.axes);
    if (this.fog && this.scene.fog === this.fog) this.scene.fog = null;

    this.grid.dispose();
    this.axes.dispose();
  }

  /** `null` for `fog: false`. Blender's mist takes the world color, so the fog matches the background unless told otherwise. */
  private static createFog(
    fog: BlenderFogOptions | false = {},
    backgroundColor: string,
  ): BlenderFog | null {
    if (fog === false) return null;

    return new BlenderFog({ ...fog, color: fog.color ?? backgroundColor });
  }

  /** Feeds the grid's levels and the axes' fade the camera as this frame left it. */
  private onControlsUpdate = (): void => {
    const { controls } = this;
    const { camera, domElement } = controls;
    const distance: number = controls.getDistance();

    this.grid.update(camera, distance, domElement?.clientWidth ?? window.innerWidth);
    this.axes.update(camera, distance);
  };

  /** Ortho side views stand the grid up and keep one axis line, like Blender. */
  private onSideViewChange = ({ axis }: { axis: SideViewAxis | null }): void => {
    this.grid.setSideViewAxis(axis);
    this.axes.setSideViewAxis(axis);
  };
}

export default BlenderViewport;
