# three-blender-controls

Blender's viewport navigation for three.js: middle-mouse orbit, pan and zoom, numpad views, `Numpad 5` perspective/ortho swap, walk mode (`Shift` + `F`), view gizmo, plus Blender's grid, axes and mist.

## Preview

### Navigation

Middle drag orbits, over the top too. `Shift` pans, `Ctrl` zooms, `Ctrl` + `Shift` dollies.

![Orbiting, panning and zooming with the middle mouse button](https://raw.githubusercontent.com/LePhenix47/three-blender-controls/master/.github/assets/navigation.webp)

### Views

The numpad and the view gizmo snap to the axis views, and Auto Perspective switches them to orthographic.

![Snapping to axis views with the numpad and the view gizmo](https://raw.githubusercontent.com/LePhenix47/three-blender-controls/master/.github/assets/views.webp)

### Walk mode

`Shift` + `F`, then mouselook and `W` `A` `S` `D`. Left click keeps the new position, right click goes back.

![Walking through the scene with Shift+F, the mouse and WASD](https://raw.githubusercontent.com/LePhenix47/three-blender-controls/master/.github/assets/flywalk.webp)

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

Render with `controls.camera`, not your own camera. `Numpad 5` and the axis views swap between a perspective and an orthographic camera, and `controls.camera` is always the active one. On resize, update your perspective camera's `aspect` as usual. The ortho camera follows it.

The CSS styles the view gizmo and the cursor shown during drags. Without it, both appear unstyled.

## Controls

| Input | Action |
| --- | --- |
| Middle drag | Orbit, over the top too |
| `Shift` + middle drag | Pan |
| `Ctrl` + middle drag | Zoom |
| `Ctrl` + `Shift` + middle drag | Dolly |
| Wheel | Zoom |
| `Numpad 1` / `Numpad 3` / `Numpad 7`, `Shift` for the opposite side | Front / right / top view |
| `Numpad 4` / `Numpad 6` / `Numpad 8` / `Numpad 2` | Orbit left / right / up / down by 15° (`settings.snap.orbitStepDeg`) |
| `Numpad 5` | Perspective / orthographic |
| `Shift` + `F` | Walk mode: `W` `A` `S` `D`, `Numpad +` / `Numpad −` for speed, left click keeps, right click cancels |

The opposite views use `Shift` instead of Blender's `Ctrl`: in Firefox, `Ctrl` + numpad digits switch tabs.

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
