// ? Injected into `LineBasicMaterial` through `onBeforeCompile`, after the chunk each one names.
// ? HALF_CELLS, LEVEL_RATIO and SKIPS_COARSER_LINES come from `material.defines`.

const varyings = /* glsl */ `
varying vec2 vGridPosition;
varying float vIsCovered;
varying vec3 vWorldPosition;
`;

const sharedUniforms = /* glsl */ `
uniform bool uIsOrtho;
uniform float uFar;
uniform vec3 uPlaneNormal;
`;

/** Goes after `#include <common>` in the vertex shader. */
export const vertexHeader = /* glsl */ `
attribute vec2 lineAcross;

uniform vec2 uCellOffset;

${varyings}
`;

/** Goes after `#include <project_vertex>`. */
export const vertexBody = /* glsl */ `
vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
// ? -1 to 1 across the grid. Its length is taken per fragment, a line's ends both sit on the edge.
vGridPosition = position.xz / HALF_CELLS;

vIsCovered = 0.0;
#ifdef SKIPS_COARSER_LINES
  // ? The line's position across itself. The offset makes it a whole count of cells from the
  // ? grid's origin, where every level lines up.
  float lineCoord = dot(position.xz + uCellOffset, lineAcross);
  float stepRemainder = mod(abs(lineCoord), LEVEL_RATIO);
  vIsCovered = float(stepRemainder < 0.5 || stepRemainder > LEVEL_RATIO - 0.5);
#endif
`;

/** Goes after `#include <common>` in the fragment shader. */
export const fragmentHeader = /* glsl */ `
${sharedUniforms}
${varyings}
`;

/*
  ? Blender's grid fades (overlay_grid.bsl.hh):
  ? - toward the grid's edge, and toward shallow viewing angles where lines turn into moiré;
  ? - in perspective, toward the far plane;
  ? - in ortho, to 0 at both the near and the far plane instead of being cut there.
  ? Replaces `#include <opaque_fragment>`, which it includes back at the end.
*/
export const fragmentBody = /* glsl */ `
if (vIsCovered > 0.5) discard;

diffuseColor.a *= 1.0 - min(1.0, length(vGridPosition));

// ? Ortho looks along the camera's z, perspective from the camera to the point.
vec3 toCamera = uIsOrtho
  ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
  : normalize(cameraPosition - vWorldPosition);
diffuseColor.a *= 1.0 - pow3(1.0 - abs(dot(toCamera, uPlaneNormal)));

if (uIsOrtho) {
  // ? -1 at the near plane, +1 at the far plane: opaque in the middle half, 0 at both planes.
  float clipDepth = abs(gl_FragCoord.z * 2.0 - 1.0);
  diffuseColor.a *= 1.0 - smoothstep(0.0, 0.5, clipDepth - 0.5);
} else {
  float halfFar = 0.5 * uFar;
  float cameraDistance = distance(cameraPosition, vWorldPosition);
  diffuseColor.a *= 1.0 - smoothstep(0.0, halfFar, cameraDistance - halfFar);
}

#include <opaque_fragment>
`;
