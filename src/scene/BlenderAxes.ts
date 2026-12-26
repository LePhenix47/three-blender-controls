import * as THREE from "three";

import type { SideViewAxis } from "../types";
import type { GridSideViewLayering } from "./BlenderGrid";

export type AxisName = "x" | "y" | "z";
import { fragmentShader, vertexShader } from "./shaders/blender-axes";

export type BlenderAxesOptions = Partial<{
  colorX: string;
  colorY: string;
  colorZ: string;
  /** Long enough that the distance fade hides the line ends. */
  lineLength: number;
  /** Fade distance as a multiple of the orbit distance, so the fade looks the same at any zoom. */
  fadeDistanceMultiplier: number;
  /**
   * `true` hides the axes behind objects, like Blender. `false` draws them over everything.
   * Ortho axis views follow the grid's `sideViewLayering` instead. Change it later with `setDepthTest`.
   */
  depthTest: boolean;
  /** Axes to draw, all 3 by default. Change it later with `setAxisVisible`. */
  visibleAxes: Partial<Record<AxisName, boolean>>;
}>;

type BlenderAxesUniforms = {
  uFadeDistance: THREE.Uniform<number>;
  uCameraForward: THREE.Uniform<THREE.Vector3>;
  uIsSideView: THREE.Uniform<boolean>;
};

/** Index of each axis line's first vertex in the position/color buffers. */
enum AxisVertexOffset {
  x = 0,
  z = 2,
  y = 4,
}

/**
 * Blender's colored world axes: infinite-looking X/Y/Z lines that fade with distance and viewing
 * angle like Blender's overlay. Add it to the scene and call `update()` every frame.
 */
class BlenderAxes extends THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> {
  public static readonly CONFIG = {
    defaults: {
      colorX: "#ff3653",
      colorY: "#7ec211",
      colorZ: "#2c8fff",
      lineLength: 10_000,
      // ? Blender's grid rescales with zoom, a fixed fade distance would sit past the horizon up close.
      fadeDistanceMultiplier: 15,
      depthTest: true,
      visibleAxes: { x: true, y: true, z: true },
    },
    renderOrders: {
      // * Drawn after the grid regardless of distance, so its small offset from the grid
      // * doesn't have to survive depth precision loss far from the camera.
      default: 1,
      // ? "behind": after the grid (-1 and -0.5), before every default (0) object.
      behind: -0.25,
    },
  } as const;

  /** Fade distance as a multiple of the orbit distance, read on every `update()`. */
  public fadeDistanceMultiplier: number;
  // ? The `depthTest` setting, kept apart from the material: ortho axis views override the material's.
  private isDepthTested: boolean;
  private sideViewAxis: SideViewAxis | null = null;
  private sideViewLayering: GridSideViewLayering = "behind";

  private get uniforms(): BlenderAxesUniforms {
    return this.material.uniforms as BlenderAxesUniforms;
  }

  /**
   * Parses a hex color without three's sRGB-to-linear conversion. The shader writes the color
   * straight out with no output encoding, so the buffer must already hold display values.
   */
  private static toDisplayColor(hex: string): THREE.Color {
    return new THREE.Color().setStyle(hex, THREE.NoColorSpace);
  }

  constructor(options: BlenderAxesOptions = {}) {
    const {
      colorX,
      colorY,
      colorZ,
      lineLength,
      fadeDistanceMultiplier,
      depthTest,
      visibleAxes,
    } = { ...BlenderAxes.CONFIG.defaults, ...options };

    super(
      BlenderAxes.createGeometry(lineLength, colorX, colorY, colorZ),
      BlenderAxes.createMaterial(),
    );

    this.fadeDistanceMultiplier = fadeDistanceMultiplier;
    this.isDepthTested = depthTest;
    for (const [axis, isVisible] of Object.entries(visibleAxes) as [AxisName, boolean][]) {
      this.setAxisVisible(axis, isVisible);
    }
    this.applyLayering();
  }

  private static createGeometry(
    lineLength: number,
    colorX: string,
    colorY: string,
    colorZ: string,
  ): THREE.BufferGeometry {
    const { r: rx, g: gx, b: bx } = BlenderAxes.toDisplayColor(colorX);
    const { r: rz, g: gz, b: bz } = BlenderAxes.toDisplayColor(colorZ);
    const { r: ry, g: gy, b: by } = BlenderAxes.toDisplayColor(colorY);

    // ? Same vertex order as `AxisVertexOffset`: X, Z, then Y.
    // prettier-ignore
    const positions = new Float32Array([
      -lineLength, 0, 0, lineLength, 0, 0,
      0, 0, -lineLength, 0, 0, lineLength,
      0, -lineLength, 0, 0, lineLength, 0,
    ]);
    // prettier-ignore
    const colors = new Float32Array([
      rx, gx, bx, rx, gx, bx,
      rz, gz, bz, rz, gz, bz,
      ry, gy, by, ry, gy, by,
    ]);
    // ? 1 = floor line fade, -1 = vertical line fade (grazing term flipped in the shader).
    const fade = new Float32Array([1, 1, 1, 1, -1, -1]);
    // ? 1 = drawn, 0 = hidden, per vertex like the color so `setAxisVisible` can flip one line.
    const visibility = new Float32Array(6).fill(1);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("fade", new THREE.BufferAttribute(fade, 1));
    geometry.setAttribute("visibility", new THREE.BufferAttribute(visibility, 1));

    return geometry;
  }

  private static createMaterial(): THREE.ShaderMaterial {
    const uniforms: BlenderAxesUniforms = {
      uFadeDistance: new THREE.Uniform(0),
      uCameraForward: new THREE.Uniform(new THREE.Vector3()),
      uIsSideView: new THREE.Uniform(false),
    };

    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }

  /** Shows or hides one axis line, like Blender's X / Y / Z overlay checkboxes. */
  public setAxisVisible(axis: AxisName, isVisible: boolean): void {
    const vertexOffset: AxisVertexOffset = AxisVertexOffset[axis];
    const visibilityAttribute = this.geometry.getAttribute("visibility") as THREE.BufferAttribute;
    const value: number = isVisible ? 1 : 0;

    visibilityAttribute.setX(vertexOffset, value);
    visibilityAttribute.setX(vertexOffset + 1, value);
    visibilityAttribute.needsUpdate = true;
  }

  /** Recolors one axis line. */
  public setAxisColor(axis: AxisName, hex: string): void {
    const vertexOffset: AxisVertexOffset = AxisVertexOffset[axis];
    const { r, g, b } = BlenderAxes.toDisplayColor(hex);
    const colorAttribute = this.geometry.getAttribute("color") as THREE.BufferAttribute;

    colorAttribute.setXYZ(vertexOffset, r, g, b);
    colorAttribute.setXYZ(vertexOffset + 1, r, g, b);
    colorAttribute.needsUpdate = true;
  }

  /** Hides the axes behind objects (`true`) or draws them over everything (`false`), outside ortho axis views. */
  public setDepthTest(isDepthTested: boolean): void {
    this.isDepthTested = isDepthTested;
    this.applyLayering();
  }

  /** Changes how the axes sit against objects in ortho axis views, the same values as the grid's. */
  public setSideViewLayering(layering: GridSideViewLayering): void {
    this.sideViewLayering = layering;
    this.applyLayering();
  }

  /** Applies the layering in an ortho axis view, the `depthTest` setting otherwise. */
  private applyLayering(): void {
    const { material } = this;
    const { default: defaultOrder, behind } = BlenderAxes.CONFIG.renderOrders;
    const layering: GridSideViewLayering =
      this.sideViewAxis === null ? "depthTested" : this.sideViewLayering;
    const isBehind: boolean = layering === "behind";

    material.depthTest = layering === "depthTested" ? this.isDepthTested : false;
    this.renderOrder = isBehind ? behind : defaultOrder;

    // ? Same as the grid: "behind" needs the opaque pass, which three draws before objects.
    const isTransparent: boolean = !isBehind;
    if (material.transparent === isTransparent) return;

    material.transparent = isTransparent;
    // ? three compiles a separate program for opaque and transparent materials.
    material.needsUpdate = true;
  }

  /** Draws only the floor axis lying on screen in an ortho front/back or left/right view, all 3 otherwise. */
  public setSideViewAxis(viewAxis: SideViewAxis | null): void {
    this.sideViewAxis = viewAxis;
    this.applyLayering();

    // ? Top and bottom views see both floor axes, so they keep the regular look.
    const axis: SideViewAxis | null = viewAxis === "y" ? null : viewAxis;
    this.uniforms.uIsSideView.value = axis !== null;

    /*
      ? The draw range picks which slice of the vertex buffer the GPU draws, without touching the
      ? buffer itself: `setDrawRange(start, count)` = draw `count` vertices starting at vertex
      ? `start`. Each line is 2 vertices (see `AxisVertexOffset`), Infinity is three's "no limit".
    */
    if (!axis) {
      this.geometry.setDrawRange(0, Infinity);
      return;
    }

    // ? Looking along x keeps the z line, looking along z keeps the x line.
    const lineOffset: AxisVertexOffset =
      axis === "x" ? AxisVertexOffset.z : AxisVertexOffset.x;

    this.geometry.setDrawRange(lineOffset, 2);
  }

  /** Feeds the fade the camera's direction and orbit distance, call it every frame. */
  public update(camera: THREE.Camera, orbitDistance: number): void {
    const { uCameraForward, uFadeDistance } = this.uniforms;

    camera.getWorldDirection(uCameraForward.value);
    uFadeDistance.value = orbitDistance * this.fadeDistanceMultiplier;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export default BlenderAxes;
