// ? Plain strings instead of .glsl files, so the lib needs no shader loader in the user's bundler.

export const vertexShader = /* glsl */ `
attribute float fade;
attribute float visibility;

varying vec3 vColor;
varying vec3 vWorldPosition;
varying float vFade;
varying float vVisibility;

void main() {
    vec4 modelPosition = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * modelPosition;

    vColor = color;
    vWorldPosition = modelPosition.xyz;
    vFade = fade;
    vVisibility = visibility;
}
`;

/*
  ? Ported from Blender's overlay grid/axis shader (overlay_grid.bsl.hh). Perspective views fade by
  ? distance (scaled to the current zoom through fadeDistance) and by viewing angle, since a line
  ? seen near edge-on turns into aliasing noise. A floor line (axisSign = 1.0) degenerates when the
  ? view is near-horizontal, a vertical line (axisSign = -1.0) when it's near-vertical, hence the
  ? flip. Orthographic has no perspective falloff: no distance fade, and the constant camera forward
  ? replaces the per-fragment view direction.
*/
const blenderLineFade = /* glsl */ `
float blenderLineFade(vec3 worldPosition, vec3 cameraForward, float fadeDistance, float axisSign) {
    float fade = 1.0;

    if (isOrthographic) {
        float grazingAngle = 0.5 + axisSign * (0.5 - abs(cameraForward.y));
        fade *= 1.0 - pow(grazingAngle, 3.0);
    } else {
        vec3 toCamera = cameraPosition - worldPosition;
        float distanceToCamera = length(toCamera);
        vec3 viewDirection = toCamera / distanceToCamera;

        float delta = distanceToCamera - fadeDistance;
        fade *= 1.0 - smoothstep(0.0, fadeDistance, delta);

        float grazingAngle = 0.5 + axisSign * (0.5 - abs(viewDirection.y));
        fade *= 1.0 - pow(grazingAngle, 3.0);
    }

    return fade;
}
`;

export const fragmentShader = /* glsl */ `
${blenderLineFade}

uniform float uFadeDistance;
uniform vec3 uCameraForward;
uniform bool uIsSideView;

varying vec3 vColor;
varying vec3 vWorldPosition;
varying float vFade;
varying float vVisibility;

void main() {
    // ? Both vertices of a line share the value, so it's exactly 0 or 1 here.
    if (vVisibility < 0.5) discard;

    float alpha = 1.0;

    // ? A side view looks at the floor edge-on, which the grazing fade would erase entirely.
    if (abs(vFade) > 0.5 && !uIsSideView) {
        alpha *= blenderLineFade(vWorldPosition, uCameraForward, uFadeDistance, sign(vFade));
    }

    // ? Without blending ("behind" layering) alpha is ignored, a fully faded line would still show.
    if (alpha <= 0.0) discard;

    gl_FragColor = vec4(vColor, alpha);
}
`;
