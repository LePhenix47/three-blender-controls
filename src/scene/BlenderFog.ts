import * as THREE from "three";

import { BLENDER_VIEWPORT_COLOR } from "../utils";

/** Curve applied to the fog's linear start → depth ramp, like Blender's mist pass. */
export type FogFalloff = "quadratic" | "linear" | "inverseQuadratic";

export type BlenderFogOptions = Partial<{
  color: string;
  /** Distance where the fog starts. */
  start: number;
  /** Distance over which it goes from clear to full. */
  depth: number;
  falloff: FogFalloff;
}>;

/**
 * Blender's mist: a scene `Fog` (`near` = start, `far` = start + depth) whose curve follows
 * Blender's falloff instead of three's linear one. `LineBasicMaterial`s (grid) use it as is,
 * `applyTo` patches other materials to the Blender curve.
 */
class BlenderFog extends THREE.Fog {
  public static readonly CONFIG = {
    defaults: {
      color: BLENDER_VIEWPORT_COLOR,
      start: 5,
      depth: 100,
      falloff: "quadratic",
    } satisfies Required<BlenderFogOptions>,
    // ? Exponent fed to `pow()` on the linear ramp.
    falloffExponents: new Map<string, number>(
      Object.entries({ quadratic: 2, linear: 1, inverseQuadratic: 0.5 }),
    ),
  } as const;

  /** Shared by every material patched with `applyTo`, so one change updates them all. */
  private readonly falloffExponent = new THREE.Uniform(2);

  constructor(options: BlenderFogOptions = {}) {
    const { color, start, depth, falloff } = {
      ...BlenderFog.CONFIG.defaults,
      ...options,
    };

    super(color, start, start + depth);
    this.setFalloff(falloff);
  }

  /** Moves where the fog starts, keeping its depth. */
  public setStart(start: number): void {
    const depth: number = this.far - this.near;
    this.near = start;
    this.far = start + depth;
  }

  /** Changes the distance over which the fog goes from clear to full. */
  public setDepth(depth: number): void {
    this.far = this.near + depth;
  }

  public setFalloff(falloff: FogFalloff): void {
    this.falloffExponent.value =
      BlenderFog.CONFIG.falloffExponents.get(falloff) ?? 2;
  }

  /** Patches `material`'s fog to Blender's falloff curve. Call once per material. */
  public applyTo(material: THREE.MeshStandardMaterial): void {
    material.fog = true;

    const previousOnBeforeCompile = material.onBeforeCompile;
    material.onBeforeCompile = (params, renderer) => {
      previousOnBeforeCompile(params, renderer);

      params.uniforms["uFogFalloffExponent"] = this.falloffExponent;

      params.fragmentShader = params.fragmentShader.replace(
        /* glsl */ `#include <common>`,
        /* glsl */ `
        #include <common>
        uniform float uFogFalloffExponent;
        `,
      );

      // ? Same ramp as three's linear fog, then bent by Blender's falloff exponent.
      params.fragmentShader = params.fragmentShader.replace(
        /* glsl */ `#include <fog_fragment>`,
        /* glsl */ `
        #ifdef USE_FOG
        float fogFactor = clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 );
        fogFactor = pow( fogFactor, uFogFalloffExponent );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
        #endif
        `,
      );
    };

    material.needsUpdate = true;
  }
}

export default BlenderFog;
