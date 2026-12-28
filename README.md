# three-blender-controls

[![npm](https://img.shields.io/npm/v/three-blender-controls)](https://www.npmjs.com/package/three-blender-controls)
[![minzipped size](https://img.shields.io/bundlephobia/minzip/three-blender-controls)](https://bundlephobia.com/package/three-blender-controls)
[![license](https://img.shields.io/npm/l/three-blender-controls)](./LICENSE)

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
  grid: { colorSmall: "#4e4e4e", colorBig: "#686868", sideViewLayering: "behind" }, // grid and axes in ortho axis views: "behind" objects like Blender, "onTop", or "depthTested"
  axes: { colorX: "#ff3653", depthTest: true, visibleAxes: { y: false } }, // depthTest false draws the axes over every object
  fog: { start: 5, depth: 100, falloff: "quadratic" }, // false leaves scene.fog alone
});

new ViewGizmo(controls, { container: myPositionedElement }); // defaults to document.body
```

Every option is optional.

`BlenderControls`:

| Option | Type | Default |
| --- | --- | --- |
| `bindings` | `Partial<Bindings>` | `DEFAULT_BINDINGS` |
| `snap.duration` | `number`, seconds, `0` snaps instantly | `0.35` |
| `snap.orbitStepDeg` | `number`, degrees per `Numpad 4` / `6` / `8` / `2` | `15` |
| `walk.speed` | `number`, units per second | `4` |
| `walk.speedStep` | `number`, `Numpad +` / `−` multiply or divide the speed by it | `1.1` |
| `walk.lookSensitivity` | `number`, radians per pixel | `0.0025` |
| `walk.boostFactor` | `number`, `Shift` multiplies the speed by it, `Alt` divides | `5` |
| `drag.zoomSensitivity` | `number` | `0.08` |
| `drag.dollySensitivity` | `number` | `0.003` |
| `autoPerspective` | `boolean`, axis views switch to ortho, orbiting out of one switches back | `true` |
| `manageProjection` | `boolean`, `false` only emits `projectionchange` | `true` |
| `orthographicCamera` / `perspectiveCamera` | your own camera for the other projection | created for you |
| `virtualCursor` | `boolean`, `{ src }` or `{ element }` | `true` |

`BlenderViewport`:

| Option | Type | Default |
| --- | --- | --- |
| `backgroundColor` | `string` | the `--bc-viewport-color` CSS variable |
| `gridLift` / `axesLift` | `number`, height above `setPosition` | `0.01` / `0.02` |
| `grid.colorSmall` / `grid.colorBig` | `string` | `"#4e4e4e"` / `"#686868"` |
| `grid.sideViewLayering` | `"behind"`, `"onTop"` or `"depthTested"` | `"behind"` |
| `axes.colorX` / `colorY` / `colorZ` | `string` | `"#ff3653"` / `"#7ec211"` / `"#2c8fff"` |
| `axes.lineLength` | `number` | `10_000` |
| `axes.fadeDistanceMultiplier` | `number`, times the orbit distance | `15` |
| `axes.depthTest` | `boolean` | `true` |
| `axes.visibleAxes` | `{ x?, y?, z? }` | all `true` |
| `fog` | `{ color, start, depth, falloff }` or `false` | `start: 5`, `depth: 100`, `falloff: "quadratic"` |

`ViewGizmo` takes `container`, which defaults to `document.body`.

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

```ts
controls.addEventListener("projectionchange", ({ isPerspective }) => {
  console.log(isPerspective ? "perspective" : "orthographic");
});
```

| Event | Payload | When |
| --- | --- | --- |
| `projectionchange` | `{ isPerspective }` | After the camera swap. With `manageProjection: false`, a request to swap. |
| `sideviewchange` | `{ axis: "x" \| "y" \| "z" \| null }` | Entering, leaving or switching an ortho axis view. `"y"` is top / bottom. |
| `walkstart` | none | Walk mode starts. |
| `walkend` | `{ confirmed }` | Walk mode ends, `confirmed` is `false` on right click. |
| `update` | none | End of every `controls.update()`, the camera is in place for the frame. |

OrbitControls' `change`, `start` and `end` still fire.

## Cleanup

Keep the instances from Setup and dispose them when tearing the scene down, e.g. on a React unmount:

```ts
gizmo.dispose();    // removes the gizmo element
viewport.dispose(); // removes the grid, axes and fog from the scene and frees their GPU memory
controls.dispose(); // removes every listener and puts `camera.up` back
```

## Notes

- Orbiting over the top changes `camera.up`.
- With `manageProjection: false`, `projectionchange` only asks for the swap: swap the camera yourself and set `controls.object`.

## Upgrading from 0.5

- The grid options `size`, `smallCellSize` and `bigCellSize` are gone. The grid now picks its cell size from the zoom, like Blender.
- The CSS class `bc-cursor--pixelated` is now `bc-cursor--bitmap`.

Every release is listed on [GitHub Releases](https://github.com/LePhenix47/three-blender-controls/releases).

## License

[ISC](./LICENSE) © Younes LAHOUITI
