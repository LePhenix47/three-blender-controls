# three-blender-controls

Blender's viewport navigation for three.js: middle-mouse orbit, pan and zoom, numpad views, Numpad 5 perspective/ortho swap, walk mode (Shift+F), view gizmo, plus Blender's grid, axes and mist.

## Install

```sh
npm install three-blender-controls three
```

`three` is a peer dependency (tested with 0.186).

## Setup

```ts
import { BlenderControls, BlenderViewport } from "three-blender-controls";
import "three-blender-controls/blender-controls.css";

const controls = new BlenderControls(camera, renderer.domElement);
// Optional: Blender's background, grid, axes and mist.
new BlenderViewport({ scene, controls, renderer });

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, controls.camera);
});
```

Render with `controls.camera`, not your own camera. Numpad 5 and the axis views swap between a perspective and an orthographic camera, and `controls.camera` is always the active one. On resize, update your perspective camera's `aspect` as usual. The ortho camera follows it.

The CSS styles the view gizmo and the cursor shown during drags. Without it, both appear unstyled.

## Controls

| Input | Action |
| --- | --- |
| Middle drag | Orbit, over the top too |
| Shift + middle drag | Pan |
| Ctrl + middle drag | Zoom |
| Ctrl + Shift + middle drag | Dolly |
| Wheel | Zoom |
| Numpad 1 / 3 / 7, Shift for the opposite side | Front / right / top view |
| Numpad 4 / 6 / 8 / 2 | Orbit left / right / up / down by 15° (`settings.snap.orbitStepDeg`) |
| Numpad 5 | Perspective / orthographic |
| Shift + F | Walk mode: WASD, Numpad + / − for speed, left click keeps, right click cancels |

The opposite views use Shift instead of Blender's Ctrl: in Firefox, Ctrl + numpad digits switch tabs.

Every binding can be changed with `setBinding`, `setBindings` and `captureNextCombo`.

## Options

```ts
new BlenderControls(camera, domElement, {
  bindings: { toggleWalk: "Shift+KeyF" },
  snap: { duration: 0.3 },
  walk: { speed: 4 },
  drag: { zoomSensitivity: 1 },
  autoPerspective: true,
  manageProjection: true,
  orthographicCamera: myOrthoCamera, // keeps its own near/far
  virtualCursor: { src: { windows: "/cursor.png" } },
});
```

All settings stay live through `controls.settings`. The look is themed with the `--bc-*` CSS variables listed at the top of `blender-controls.css`.

## Events

`projectionchange`, `sideviewchange`, `walkstart`, `walkend`, `update`, plus OrbitControls' `change`, `start` and `end`.

## Notes

- Orbiting over the top changes `camera.up`. `controls.dispose()` puts it back.
- With `manageProjection: false`, `projectionchange` only asks for the swap: swap the camera yourself and set `controls.object`.

## Development

```sh
bun install
bun run build       # dist/: bundled JS + .d.ts
bun run typecheck
bun test
```

## Release

One-time setup: add an `NPM_TOKEN` repository secret on GitHub (npmjs.com > Access Tokens > Granular, "Read and write").

```sh
bun run release:patch   # or release:minor / release:major
```

`bun pm version` bumps the version, commits and tags it (it refuses a dirty tree), then the tag gets pushed. The tag starts the "Publish to npm" workflow, which typechecks, tests, builds and publishes with provenance.

Every push and pull request also runs the CI workflow: typecheck, tests, build.
