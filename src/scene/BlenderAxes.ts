import * as THREE from "three";

import type { SideViewAxis } from "../types";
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
   * Change it later with `axes.material.depthTest`.
   */
  depthTest: boolean;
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
    },
  } as const;

  /** Fade distance as a multiple of the orbit distance, read on every `update()`. */
  public fadeDistanceMultiplier: number;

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
    } = { ...BlenderAxes.CONFIG.defaults, ...options };

    super(
      BlenderAxes.createGeometry(lineLength, colorX, colorY, colorZ),
      BlenderAxes.createMaterial(),
    );

    this.fadeDistanceMultiplier = fadeDistanceMultiplier;
    this.material.depthTest = depthTest;
    // * Drawn after the grid regardless of distance, so its small offset from the grid
    // * doesn't have to survive depth precision loss far from the camera.
    this.renderOrder = 1;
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

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("fade", new THREE.BufferAttribute(fade, 1));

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

  /** Recolors one axis line. */
  public setAxisColor(axis: "x" | "y" | "z", hex: string): void {
    const vertexOffset: AxisVertexOffset = AxisVertexOffset[axis];
    const { r, g, b } = BlenderAxes.toDisplayColor(hex);
    const colorAttribute = this.geometry.getAttribute("color") as THREE.BufferAttribute;

    colorAttribute.setXYZ(vertexOffset, r, g, b);
    colorAttribute.setXYZ(vertexOffset + 1, r, g, b);
    colorAttribute.needsUpdate = true;
  }

  /** Draws only the floor axis lying on screen in an ortho side view, all 3 otherwise (`null`). */
  public setSideViewAxis(axis: SideViewAxis | null): void {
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
