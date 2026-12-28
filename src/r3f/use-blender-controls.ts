import { useThree } from "@react-three/fiber";

import BlenderControlsImpl from "../BlenderControls";

/**
 * The controls a component works with: `controls` if given, else R3F's default controls when they
 * are `BlenderControls` (<BlenderControls makeDefault />), else `null`.
 */
export function useBlenderControls(controls?: BlenderControlsImpl | null): BlenderControlsImpl | null {
  const defaultControls = useThree(({ controls }) => controls);
  if (controls) return controls;

  return defaultControls instanceof BlenderControlsImpl ? defaultControls : null;
}
