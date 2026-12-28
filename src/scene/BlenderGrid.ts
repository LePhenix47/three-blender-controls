import * as THREE from "three";

import type { SideViewAxis } from "../types";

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
      BlenderGrid.addFades(grid, !isCoarsest, cellOffset);
      // ? Objects still hide the grid, but the grid doesn't hide anything: the axes lying on its
      // ? center lines would z-fight it far from the camera, where a small lift stops winning.
      grid.material.depthWrite = false;
      // ? Blender's grid ignores the mist, it fades on its own.
      grid.material.fog = false;

      this.levels.push(grid);
      this.levelCellOffsets.push(cellOffset);
    }

    this.applyLayering();
    this.add(...this.levels);
  }

  /**
   * Blender's grid fades (overlay_grid.bsl.hh), on top of `LineBasicMaterial`:
   * - toward the grid's edge, and toward shallow viewing angles where lines turn into moiré;
   * - in perspective, toward the far plane;
   * - in ortho, to 0 at both the near and the far plane instead of being cut there.
   * Lines a coarser level also draws get skipped, or the two would blend into a brighter line.
   */
  private static addFades(
    { material }: THREE.GridHelper,
    skipsCoarserLines: boolean,
    cellOffset: THREE.Uniform<THREE.Vector2>,
  ): void {
    const { cellsPerLevel, levelRatio } = BlenderGrid.CONFIG;
    const halfSize: string = (cellsPerLevel / 2).toFixed(1);
    const ratio: string = levelRatio.toFixed(1);

    // ? The fades go through alpha.
    material.transparent = true;

    material.onBeforeCompile = (parameters) => {
      parameters.uniforms["uSkipsCoarserLines"] = new THREE.Uniform(skipsCoarserLines ? 1 : 0);
      parameters.uniforms["uCellOffset"] = cellOffset;

      const varyings = /* glsl */ `
        varying float vIsOrtho;
        varying float vFar;
        varying vec2 vGridPosition;
        varying float vIsCovered;
        varying vec3 vWorldPosition;
        varying vec3 vPlaneNormal;`;

      // ? three only sets `isOrthographic` for mesh and shader materials, so the grid reads it from
      // ? its projection: [3][3] is 1 in ortho, 0 in perspective.
      parameters.vertexShader = parameters.vertexShader
        .replace(
          /* glsl */ `#include <common>`,
          /* glsl */ `#include <common>
          uniform float uSkipsCoarserLines;
          uniform vec2 uCellOffset;
          ${varyings}`,
        )
        .replace(
          /* glsl */ `#include <project_vertex>`,
          /* glsl */ `#include <project_vertex>
          vIsOrtho = projectionMatrix[3][3];
          vFar = projectionMatrix[3][2] / (projectionMatrix[2][2] + 1.0);
          vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          vPlaneNormal = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          // ? -1 to 1 across the grid. Its length is taken per fragment, a line's ends both sit on the edge.
          vGridPosition = position.xz / ${halfSize};

          // ? A line along z keeps the same x, and its ends sit on the grid's edge at z = ±half size.
          // ? The offset makes it a whole count of cells from the grid's origin, where every level lines up.
          float lineCoord = abs(position.z) == ${halfSize}
            ? position.x + uCellOffset.x
            : position.z + uCellOffset.y;
          float stepRemainder = mod(abs(lineCoord), ${ratio});
          vIsCovered = uSkipsCoarserLines * float(stepRemainder < 0.5 || stepRemainder > ${ratio} - 0.5);`,
        );

      parameters.fragmentShader = parameters.fragmentShader
        .replace(
          /* glsl */ `#include <common>`,
          /* glsl */ `#include <common>
          ${varyings}`,
        )
        .replace(
          /* glsl */ `#include <opaque_fragment>`,
          /* glsl */ `if (vIsCovered > 0.5) discard;

          diffuseColor.a *= 1.0 - min(1.0, length(vGridPosition));

          // ? Ortho looks along the camera's z, perspective from the camera to the point.
          vec3 toCamera = vIsOrtho > 0.5
            ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
            : normalize(cameraPosition - vWorldPosition);
          diffuseColor.a *= 1.0 - pow3(1.0 - abs(dot(toCamera, vPlaneNormal)));

          if (vIsOrtho > 0.5) {
            // ? -1 at the near plane, +1 at the far plane: opaque in the middle half, 0 at both planes.
            float clipDepth = abs(gl_FragCoord.z * 2.0 - 1.0);
            diffuseColor.a *= 1.0 - smoothstep(0.0, 0.5, clipDepth - 0.5);
          } else {
            float halfFar = 0.5 * vFar;
            float cameraDistance = distance(cameraPosition, vWorldPosition);
            diffuseColor.a *= 1.0 - smoothstep(0.0, halfFar, cameraDistance - halfFar);
          }
          #include <opaque_fragment>`,
        );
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
    const { cameraPosition, viewDirection, viewCenter } = this;
    const isOrtho: boolean = camera instanceof THREE.OrthographicCamera;
    // ? Side and top/bottom views start at the camera level, other views add a finer sub-level.
    const isAxisView: boolean = isOrtho && this.sideViewAxis !== null;

    this.updateMatrixWorld();
    camera.getWorldPosition(cameraPosition);
    camera.getWorldDirection(viewDirection);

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

    if (camera instanceof THREE.OrthographicCamera) {
      if (this.sideViewAxis === null) return orbitDistance;

      const { left, right, zoom } = camera;
      const { orthoLevelPixels } = BlenderGrid.CONFIG;
      return (((right - left) / zoom) * orthoLevelPixels) / Math.max(viewportWidth, 1);
    }

    planeNormal.set(0, 1, 0).transformDirection(this.matrixWorld);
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
