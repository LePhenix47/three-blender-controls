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
  size: number;
  smallCellSize: number;
  bigCellSize: number;
  colorSmall: string;
  colorBig: string;
  /** How the grid sits against objects in ortho axis views. The axes follow it too. Outside axis views the grid is depth tested and the axes use their own `depthTest`. Change it later with `viewport.setSideViewLayering`. */
  sideViewLayering: GridSideViewLayering;
}>;

/**
 * Blender's floor grid: fine cells under coarse cells (10x, Blender's level-to-level ratio). Two
 * `GridHelper`s instead of a shader, their `LineBasicMaterial` gets the scene's fog for free.
 */
class BlenderGrid extends THREE.Group {
  public static readonly CONFIG = {
    defaults: {
      size: 1_000,
      smallCellSize: 1,
      bigCellSize: 10,
      colorSmall: "#5a5a5a",
      colorBig: "#9a9a9a",
      sideViewLayering: "behind",
    },
    // ? Ortho side views stand the grid up to face the camera, tilted around the floor axis on screen.
    sideViewTiltDeg: 90,
    renderOrders: {
      small: 0,
      // * Keeps the small grid from hiding the big one
      big: 0.5,
      // ? Added in "behind": draws the grid before every default (0) object, so they paint over it.
      behindOffset: -1,
    },
  } as const;

  private readonly smallGrid: THREE.GridHelper;
  private readonly bigGrid: THREE.GridHelper;
  private sideViewLayering: GridSideViewLayering;
  private sideViewAxis: SideViewAxis | null = null;

  private static setGridColor(grid: THREE.GridHelper, hex: string): void {
    const { r, g, b } = new THREE.Color(hex);
    const colorAttribute = grid.geometry.getAttribute("color") as THREE.BufferAttribute;

    for (let i = 0; i < colorAttribute.count; i++) {
      colorAttribute.setXYZ(i, r, g, b);
    }
    colorAttribute.needsUpdate = true;
  }

  constructor(options: BlenderGridOptions = {}) {
    super();

    const { size, smallCellSize, bigCellSize, colorSmall, colorBig, sideViewLayering } = {
      ...BlenderGrid.CONFIG.defaults,
      ...options,
    };

    this.sideViewLayering = sideViewLayering;
    this.smallGrid = new THREE.GridHelper(size, size / smallCellSize, colorSmall, colorSmall);
    this.bigGrid = new THREE.GridHelper(size, size / bigCellSize, colorBig, colorBig);
    this.bigGrid.renderOrder = BlenderGrid.CONFIG.renderOrders.big;
    for (const grid of [this.smallGrid, this.bigGrid]) {
      BlenderGrid.addOrthoClipFade(grid);
      // ? Objects still hide the grid, but the grid doesn't hide anything: the axes lying on its
      // ? center lines would z-fight it far from the camera, where a small lift stops winning.
      grid.material.depthWrite = false;
    }

    this.add(this.smallGrid, this.bigGrid);
  }

  /**
   * Blender's ortho grid fade (overlay_grid_frag.glsl): in ortho, the grid fades to 0 at both the
   * near and the far plane instead of being cut there, and skips the fog, which only fades the far side.
   */
  private static addOrthoClipFade({ material }: THREE.GridHelper): void {
    // ? The fade goes through alpha.
    material.transparent = true;

    material.onBeforeCompile = (parameters) => {
      // ? three only sets `isOrthographic` for mesh and shader materials, so the grid reads it from
      // ? its projection: [3][3] is 1 in ortho, 0 in perspective.
      parameters.vertexShader = parameters.vertexShader
        .replace(
          /* glsl */ `#include <common>`,
          /* glsl */ `#include <common>
          varying float vIsOrtho;`,
        )
        .replace(
          /* glsl */ `#include <project_vertex>`,
          /* glsl */ `#include <project_vertex>
          vIsOrtho = projectionMatrix[3][3];`,
        );

      parameters.fragmentShader = parameters.fragmentShader
        .replace(
          /* glsl */ `#include <common>`,
          /* glsl */ `#include <common>
          varying float vIsOrtho;`,
        )
        .replace(
          /* glsl */ `#include <opaque_fragment>`,
          /* glsl */ `if (vIsOrtho > 0.5) {
            // ? -1 at the near plane, +1 at the far plane: opaque in the middle half, 0 at both planes.
            float clipDepth = abs(gl_FragCoord.z * 2.0 - 1.0);
            diffuseColor.a *= 1.0 - smoothstep(0.0, 0.5, clipDepth - 0.5);
          }
          #include <opaque_fragment>`,
        )
        .replace(
          /* glsl */ `#include <fog_fragment>`,
          /* glsl */ `if (vIsOrtho < 0.5) {
            #include <fog_fragment>
          }`,
        );
    };
  }

  /** Recolors the fine grid. */
  public setSmallColor(hex: string): void {
    BlenderGrid.setGridColor(this.smallGrid, hex);
  }

  /** Recolors the coarse grid. */
  public setBigColor(hex: string): void {
    BlenderGrid.setGridColor(this.bigGrid, hex);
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

  /** Applies the layering in an ortho axis view, plain depth testing otherwise. */
  private applyLayering(): void {
    const { small, big, behindOffset } = BlenderGrid.CONFIG.renderOrders;
    const layering: GridSideViewLayering =
      this.sideViewAxis === null ? "depthTested" : this.sideViewLayering;
    const isBehind: boolean = layering === "behind";
    const orderOffset: number = isBehind ? behindOffset : 0;

    for (const [grid, renderOrder] of [
      [this.smallGrid, small],
      [this.bigGrid, big],
    ] as const) {
      const { material } = grid;
      material.depthTest = layering === "depthTested";
      grid.renderOrder = renderOrder + orderOffset;

      /*
        ? "behind" moves the grid to the opaque pass, which three draws before objects: a transparent
        ? grid would always draw after them. The ortho fade needs blending, but the stood-up grid
        ? faces the camera at one depth, where the fade is fully opaque anyway.
      */
      const isTransparent: boolean = !isBehind;
      if (material.transparent === isTransparent) continue;

      material.transparent = isTransparent;
      // ? three compiles a separate program for opaque and transparent materials.
      material.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const grid of [this.smallGrid, this.bigGrid]) {
      grid.geometry.dispose();
      grid.material.dispose();
    }
  }
}

export default BlenderGrid;
