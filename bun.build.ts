// ? Bundles the JS. Types come from `tsc -p tsconfig.build.json`, see the "build" script.

import { rm } from "node:fs/promises";

// ? Chunk names change with their content, an old build's chunks would stay in dist and get published.
await rm("dist", { recursive: true, force: true });

const result = await Bun.build({
  // ? Vanilla entry and React Three Fiber entry (`three-blender-controls/r3f`).
  entrypoints: ["src/index.ts", "src/r3f/index.ts"],
  outdir: "dist",
  root: "src",
  // ? Code both entries use goes in a shared chunk: one `BlenderControls` class, so `instanceof` works across them.
  splitting: true,
  // ? The production JSX runtime (`react/jsx-runtime`), not the dev one that adds debug info to every element.
  jsx: { development: false },
  target: "browser",
  format: "esm",
  sourcemap: "external",
  // ? Dependencies stay imports: the app installs them once, instead of a copy inside this bundle.
  packages: "external",
});

if (!result.success) {
  console.error("❎ Build failed");
  for (const message of result.logs) console.error(message);
  process.exit(1);
}

// ? The stylesheet ships as is, apps import it on their own: `three-blender-controls/blender-controls.css`.
await Bun.write("dist/blender-controls.css", Bun.file("src/blender-controls.css"));

console.log("✅ Build complete");
