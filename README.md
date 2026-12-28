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

`Shift` + `F`, then mouselook and `W` `A` `S` `D`, `E` / `Q` to go up / down. Hold `Shift` to go faster, `Alt` to go slower. Walking switches to perspective. Left click keeps the new position, right click goes back.

![Walking through the scene with Shift+F, the mouse and WASD](https://raw.githubusercontent.com/LePhenix47/three-blender-controls/master/.github/assets/flywalk.webp)

## Install

```sh
npm install three-blender-controls three
```

`three` is a peer dependency (tested with 0.186).

## Setup

```ts
import { BlenderControls, BlenderViewport, ViewGizmo } from "three-blender-controls";
import "three-blender-controls/blender-controls.css";

const controls = new BlenderControls(camera, renderer.domElement);
// Optional: Blender's background, grid, axes and mist.
new BlenderViewport({ scene, controls, renderer });
// Optional: the view gizmo, clicking an axis snaps to its view.
new ViewGizmo(controls);

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, controls.camera);
});
```

Render with `controls.camera`, not your own camera. `Numpad 5` and the axis views swap between a perspective and an orthographic camera, and `controls.camera` is always the active one. On resize, update your perspective camera's `aspect` as usual. The ortho camera follows it. Zooming in ortho moves the camera closer, like Blender, so the zoom carries over to perspective and is part of the camera position you save.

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
| `Shift` + `F` | Walk mode: `W` `A` `S` `D`, `E` / `Q` up / down, hold `Shift` / `Alt` for fast / slow, `Numpad +` / `Numpad −` for speed, left click keeps, right click cancels |
| One-finger drag (touch) | Orbit |
| Two-finger pinch / drag (touch) | Zoom / pan |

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
  orthographicCamera: myOrthoCamera, // keeps its own near/far, and zooms with `zoom`
  virtualCursor: { src: { windows: "/cursor.png" } },
});
```

```ts
new BlenderViewport({ scene, controls, renderer }, {
  backgroundColor: "#3f3f3f", // defaults to the --bc-viewport-color CSS variable
  grid: { colorSmall: "#5a5a5a", colorBig: "#9a9a9a", sideViewLayering: "behind" }, // grid and axes in ortho axis views: "behind" objects like Blender, "onTop", or "depthTested"
  axes: { colorX: "#ff3653", depthTest: true, visibleAxes: { y: false } }, // depthTest false draws the axes over every object
  fog: { start: 5, depth: 100, falloff: "quadratic" }, // false leaves scene.fog alone
});

new ViewGizmo(controls, { container: myPositionedElement }); // defaults to document.body
```

The look is themed with the `--bc-*` CSS variables listed at the top of `blender-controls.css`.

## Changing things later

- `controls.settings`: every `snap`, `walk`, `drag` and `autoPerspective` value, read live.
- `controls.setVirtualCursor(option)` takes the same values as `virtualCursor`. `setCursorImage(src)` only swaps the image.
- `controls.setPerspective(isPerspective)` and `controls.snapToView(view)` do the same as `Numpad 5` and the axis views.
- `viewport.grid.setSmallColor` / `setBigColor`, `viewport.axes.setAxisColor(axis, hex)`, `viewport.axes.setAxisVisible(axis, isVisible)`, `viewport.axes.fadeDistanceMultiplier`, `viewport.axes.setDepthTest(isDepthTested)`.
- `viewport.setSideViewLayering(layering)` for the grid and axes in ortho axis views.
- `viewport.fog.setStart` / `setDepth` / `setFalloff`, plus `fog.color`.
- `viewport.setBackgroundColor`, `viewport.setPosition`, `viewport.gridLift` / `axesLift`.
- `gizmo.setContainer(element)` moves the gizmo.

## Events

`projectionchange`, `sideviewchange`, `walkstart`, `walkend`, `update`, plus OrbitControls' `change`, `start` and `end`.

## Notes

- Orbiting over the top changes `camera.up`. `controls.dispose()` puts it back.
- With `manageProjection: false`, `projectionchange` only asks for the swap: swap the camera yourself and set `controls.object`.
