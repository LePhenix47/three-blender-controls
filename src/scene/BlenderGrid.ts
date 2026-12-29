import * as THREE from "three";
import { isOrthographicCamera, isPerspectiveCamera } from "../utils";

import type { SideViewAxis } from "../types";
import { fragmentBody, fragmentHeader, vertexBody, vertexHeader } from "./shaders/blender-grid";

/**
 * How the grid of an ortho axis view (stood up in side views, flat in top/bottom views) sits against objects:
 * - `"behind"`: under every object, like Blender
 * - `"onTop"`: over every object
 * - `"depthTested"`: a real plane through the grid's position, objects in front hide it and it hides objects behind
 */
export type GridSideViewLayering = "behind" | "onTop" | "depthTested";

export type BlenderGridOptions = Partial<{
  /** Color of the finest lines, Blender's theme "Grid". */
  colorSmall: string;
  /** Color of the coarser lines, Blender's theme "Grid Emphasis". */
  colorBig: string;
  /** How the grid sits against objects in ortho axis views. The axes follow it too. Outside axis views the grid is depth tested and the axes use their own `depthTest`. Change it later with `viewport.setSideViewLayering`. */
  sideViewLayering: GridSideViewLayering;
}>;

/**
 * Blender's floor grid (`overlay_grid.bsl.hh`): three levels of lines 10x apart, picked from how far
 * the camera is. Zooming out fades the finest level away while the next one loses its emphasis and
 * takes its place, and the grid moves along with the view so it never runs out. One `GridHelper`
 * per level, scaled to the level's cell size.
 */
class BlenderGrid extends THREE.Group {
  public static readonly CONFIG = {
    defaults: {
      // ? Blender's default theme: grid #545454 lightened by 10 at 50% alpha over the #3d3d3d background,
      // ? and grid major #545454 lightened by 20 (overlay_instance.cc).
      colorSmall: "#4e4e4e",
      colorBig: "#686868",
      sideViewLayering: "behind",
    },
    levelCount: 3,
    levelRatio: 10,
    // ? Cells per level. Blender draws 150 in perspective, a bit more covers wide ortho views too.
    cellsPerLevel: 200,
    // ? Finest and coarsest cell sizes as powers of 10, 1 mm to 10 km like Blender's metric steps.
    cellExponentRange: { min: -3, max: 4 },
    // ? Ortho axis views pick the level from the world size of this many screen pixels, Blender's value.
    orthoLevelPixels: 60,
    // ? Ortho side views stand the grid up to face the camera, tilted around the floor axis on screen.
    sideViewTiltDeg: 90,
    renderOrders: {
      // * Each level draws after the finer one, so a fading level never covers a coarser one
      levelStep: 0.25,
      // ? Added in "behind": draws the grid before every default (0) object, so they paint over it.
      behindOffset: -1,
    },
    // ? "behind" draws in the opaque pass, which ignores alpha: a level shows only past half its fade.
    opaqueVisibleAlpha: 0.5,
  } as const;

  private readonly levels: THREE.GridHelper[] = [];
  // ? Each level's position in its own cells, so the shader finds the lines a coarser level draws.
  private readonly levelCellOffsets: THREE.Uniform<THREE.Vector2>[] = [];
  private readonly colorSmall: THREE.Color;
  private readonly colorBig: THREE.Color;
  // ? Last fractional level, so a color change applies before the next `update()`.
  private levelFraction = 0;
  private sideViewLayering: GridSideViewLayering;
  private sideViewAxis: SideViewAxis | null = null;
  private isOpaquePass = false;

  private readonly cameraPosition = new THREE.Vector3();
  private readonly viewDirection = new THREE.Vector3();
  private readonly planeNormal = new THREE.Vector3();
  private readonly planeOrigin = new THREE.Vector3();
  private readonly viewCenter = new THREE.Vector3();

  // ? The same for every level, set once per frame in `update()`.
  private readonly sharedUniforms = {
    uIsOrtho: new THREE.Uniform(false),
    uFar: new THREE.Uniform(1),
    uPlaneNormal: new THREE.Uniform(this.planeNormal),
  };

  /**
   * Blender's fractional camera level: the exponent of the largest step at or below `distance`,
   * plus how far `distance` got toward the next step.
   */
  private static getCameraLevel(distance: number): number {
    const { cellExponentRange, levelRatio } = BlenderGrid.CONFIG;
    const { min, max } = cellExponentRange;

    const safeDistance: number = Math.max(distance, levelRatio ** min);
    const exponent: number = Math.floor(Math.log10(safeDistance));
    const step: number = levelRatio ** exponent;
    // ? Linear between two steps like Blender, not logarithmic.
    const level: number = exponent + (safeDistance - step) / (step * (levelRatio - 1));

    return THREE.MathUtils.clamp(level, min, max);
  }

  constructor(options: BlenderGridOptions = {}) {
    super();

    const { colorSmall, colorBig, sideViewLayering } = {
      ...BlenderGrid.CONFIG.defaults,
      ...options,
    };
    const { levelCount, cellsPerLevel } = BlenderGrid.CONFIG;

    this.sideViewLayering = sideViewLayering;
    this.colorSmall = new THREE.Color(colorSmall);
    this.colorBig = new THREE.Color(colorBig);

    for (let index = 0; index < levelCount; index++) {
      // ? White lines, the level's color comes from `material.color`, which multiplies them.
      const grid = new THREE.GridHelper(cellsPerLevel, cellsPerLevel, 0xffffff, 0xffffff);
      // ? Only the coarsest level draws every line, the others skip the ones a coarser level draws.
      const isCoarsest: boolean = index === levelCount - 1;
      const cellOffset = new THREE.Uniform(new THREE.Vector2());
      BlenderGrid.addLineAcross(grid.geometry);
      BlenderGrid.extendShader(grid.material, !isCoarsest, cellOffset, this.sharedUniforms);
      // ? Objects still hide the grid, but the grid doesn't hide anything: the axes lying on its
      // ? center lines would z-fight it far from the camera, where a small lift stops winning.
      grid.material.depthWrite = false;
      // ? Blender's grid ignores the mist, it fades on its own.
      grid.material.fog = false;
      // ? An overlay, not part of the render: tone mapping (R3F turns ACES on by default) would
      // ? darken the theme's greys below the background, which isn't tone mapped.
      grid.material.toneMapped = false;

      this.levels.push(grid);
      this.levelCellOffsets.push(cellOffset);
    }

    this.applyLayering();
    this.add(...this.levels);
  }

  /**
   * Adds `lineAcross`, the axis each line's position is measured on: x for a line running along z,
   * z for a line running along x. Read from the segment's two ends, not from GridHelper's vertex order.
   */
  private static addLineAcross(geometry: THREE.BufferGeometry): void {
    const { position } = geometry.attributes;
    if (!position) return;

    const across = new Float32Array(position.count * 2);

    for (let start = 0; start < position.count; start += 2) {
      const runsAlongZ: boolean = position.getX(start) === position.getX(start + 1);
      const [acrossX, acrossZ] = runsAlongZ ? [1, 0] : [0, 1];
      across.set([acrossX, acrossZ, acrossX, acrossZ], start * 2);
    }

    geometry.setAttribute("lineAcross", new THREE.BufferAttribute(across, 2));
  }

  /**
   * Adds Blender's grid fades to `LineBasicMaterial` (see `shaders/blender-grid.ts`). With
   * `skipsCoarserLines`, the lines a coarser level also draws get skipped, or the two would blend
   * into a brighter line.
   */
  private static extendShader(
    material: THREE.LineBasicMaterial,
    skipsCoarserLines: boolean,
    cellOffset: THREE.Uniform<THREE.Vector2>,
    sharedUniforms: Record<string, THREE.IUniform>,
  ): void {
    const { cellsPerLevel, levelRatio } = BlenderGrid.CONFIG;

    // ? The fades go through alpha.
    material.transparent = true;
    material.defines = {
      HALF_CELLS: (cellsPerLevel / 2).toFixed(1),
      LEVEL_RATIO: levelRatio.toFixed(1),
      ...(skipsCoarserLines ? { SKIPS_COARSER_LINES: "" } : {}),
    };

    material.onBeforeCompile = (parameters) => {
      Object.assign(parameters.uniforms, sharedUniforms, { uCellOffset: cellOffset });

      parameters.vertexShader = parameters.vertexShader
        .replace("#include <common>", `#include <common>\n${vertexHeader}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n${vertexBody}`);

      parameters.fragmentShader = parameters.fragmentShader
        .replace("#include <common>", `#include <common>\n${fragmentHeader}`)
        .replace("#include <opaque_fragment>", fragmentBody);
    };
  }

  /** Recolors the finest lines. */
  public setSmallColor(hex: string): void {
    this.colorSmall.set(hex);
    this.applyLevelLooks();
  }

  /** Recolors the coarser lines. */
  public setBigColor(hex: string): void {
    this.colorBig.set(hex);
    this.applyLevelLooks();
  }

  /**
   * Picks the levels for this view and moves them with it, call it every frame. `viewportWidth` is
   * the canvas width in CSS pixels, ortho axis views size their cells from it.
   */
  public update(camera: THREE.Camera, orbitDistance: number, viewportWidth: number): void {
    const { levelRatio } = BlenderGrid.CONFIG;
    const { cameraPosition, viewDirection, viewCenter, sharedUniforms } = this;
    const isOrtho: boolean = isOrthographicCamera(camera);
    // ? Side and top/bottom views start at the camera level, other views add a finer sub-level.
    const isAxisView: boolean = isOrtho && this.sideViewAxis !== null;

    this.updateMatrixWorld();
    camera.getWorldPosition(cameraPosition);
    camera.getWorldDirection(viewDirection);
    this.planeNormal.set(0, 1, 0).transformDirection(this.matrixWorld);

    sharedUniforms.uIsOrtho.value = isOrtho;
    if (isPerspectiveCamera(camera)) sharedUniforms.uFar.value = camera.far;

    const viewDistance: number = this.getViewDistance(camera, orbitDistance, viewportWidth);
    const cameraLevel: number = BlenderGrid.getCameraLevel(viewDistance);
    const baseExponent: number = Math.floor(cameraLevel) - (isAxisView ? 0 : 1);
    this.levelFraction = cameraLevel - Math.floor(cameraLevel);

    // ? Blender centers the grid where the view looks, `viewDistance` ahead (the orbit target in ortho).
    viewCenter
      .copy(cameraPosition)
      .addScaledVector(viewDirection, isOrtho ? orbitDistance : viewDistance);
    this.worldToLocal(viewCenter);

    for (const [index, grid] of this.levels.entries()) {
      const cellSize: number = levelRatio ** (baseExponent + index);
      const cellsX: number = Math.round(viewCenter.x / cellSize);
      const cellsZ: number = Math.round(viewCenter.z / cellSize);

      grid.scale.setScalar(cellSize);
      // ? Snapped to the level's own cells, so its lines stay put while the grid follows the view.
      grid.position.set(cellsX * cellSize, 0, cellsZ * cellSize);
      this.levelCellOffsets[index]?.value.set(cellsX, cellsZ);
    }

    this.applyLevelLooks();
  }

  /** Stands the grid up to face the camera in an ortho side view, lays it flat otherwise, and applies the layering in any ortho axis view. */
  public setSideViewAxis(axis: SideViewAxis | null): void {
    const tilt: number = THREE.MathUtils.degToRad(BlenderGrid.CONFIG.sideViewTiltDeg);
    // ? Looking along z tilts around x, looking along x tilts around z.
    const tiltX: number = axis === "z" ? tilt : 0;
    const tiltZ: number = axis === "x" ? tilt : 0;

    this.rotation.set(tiltX, 0, tiltZ);

    this.sideViewAxis = axis;
    this.applyLayering();
  }

  /** Changes how the grid sits against objects in ortho axis views, right away if the view is one. */
  public setSideViewLayering(layering: GridSideViewLayering): void {
    this.sideViewLayering = layering;
    this.applyLayering();
  }

  public dispose(): void {
    for (const { geometry, material } of this.levels) {
      geometry.dispose();
      material.dispose();
    }
  }

  /**
   * How far the view is from the grid, which picks the levels like Blender's `camera_level`:
   * - perspective: the camera's height over the grid, up to twice that when looking along it;
   * - ortho axis views: the world size of `orthoLevelPixels` screen pixels;
   * - other ortho views: the orbit distance.
   */
  private getViewDistance(
    camera: THREE.Camera,
    orbitDistance: number,
    viewportWidth: number,
  ): number {
    const { cameraPosition, viewDirection, planeNormal, planeOrigin } = this;

    if (isOrthographicCamera(camera)) {
      if (this.sideViewAxis === null) return orbitDistance;

      const { left, right, zoom } = camera;
      const { orthoLevelPixels } = BlenderGrid.CONFIG;
      return (((right - left) / zoom) * orthoLevelPixels) / Math.max(viewportWidth, 1);
    }

    this.getWorldPosition(planeOrigin);

    const height: number = Math.abs(planeOrigin.sub(cameraPosition).dot(planeNormal));
    const facing: number = Math.abs(viewDirection.dot(planeNormal));
    // ? Blender's mix(height / facing, height, 1 - facing), which simplifies to this.
    return height * (2 - facing);
  }

  /**
   * Blender's level looks: the finest level fades out with the fractional level, the middle one
   * goes from the emphasis color to the plain one, the coarsest stays emphasized.
   */
  private applyLevelLooks(): void {
    const { colorSmall, colorBig, levelFraction, isOpaquePass } = this;
    const { opaqueVisibleAlpha } = BlenderGrid.CONFIG;

    for (const [index, grid] of this.levels.entries()) {
      const { material } = grid;
      const emphasis: number = THREE.MathUtils.clamp(index - levelFraction, 0, 1);
      const alpha: number = THREE.MathUtils.clamp(index + 1 - levelFraction, 0, 1);

      material.color.lerpColors(colorSmall, colorBig, emphasis);
      material.opacity = alpha;
      grid.visible = !isOpaquePass || alpha >= opaqueVisibleAlpha;
    }
  }

  /** Applies the layering in an ortho axis view, plain depth testing otherwise. */
  private applyLayering(): void {
    const { levelStep, behindOffset } = BlenderGrid.CONFIG.renderOrders;
    const layering: GridSideViewLayering =
      this.sideViewAxis === null ? "depthTested" : this.sideViewLayering;
    const isBehind: boolean = layering === "behind";
    const orderOffset: number = isBehind ? behindOffset : 0;

    this.isOpaquePass = isBehind;

    for (const [index, grid] of this.levels.entries()) {
      const { material } = grid;
      material.depthTest = layering === "depthTested";
      grid.renderOrder = index * levelStep + orderOffset;

      /*
        ? "behind" moves the grid to the opaque pass, which three draws before objects: a transparent
        ? grid would always draw after them. The fades need blending, but the stood-up grid faces
        ? the camera at one depth, where they barely apply anyway.
      */
      const isTransparent: boolean = !isBehind;
      if (material.transparent === isTransparent) continue;

      material.transparent = isTransparent;
      // ? three compiles a separate program for opaque and transparent materials.
      material.needsUpdate = true;
    }

    this.applyLevelLooks();
  }
}

export default BlenderGrid;
