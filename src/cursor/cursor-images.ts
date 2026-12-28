import {
  cursorMac,
  cursorUbuntu,
  cursorWindows,
  cursorWindowsSrcset,
} from "./cursor-image-data";

export type Platform = "windows" | "mac" | "ubuntu";

export type CursorImage = {
  readonly src: string;
  /** Frames per display scale, for OSes that swap the cursor image instead of resizing it. */
  readonly srcset?: string;
  /** `bc-cursor--*` modifier that sizes it, see `blender-controls.css`. */
  readonly modifier: "bitmap" | "vector";
};

/** A custom cursor image: one URL for every OS, or one per OS (OSes left out keep the built-in image). */
export type CursorImageSource = string | Partial<Record<Platform, string>>;

/** The real OS cursor of each platform, so the virtual cursor reads as native instead of a demo. */
export const CURSOR_IMAGES: Readonly<Record<Platform, CursorImage>> = {
  windows: { src: cursorWindows, srcset: cursorWindowsSrcset, modifier: "bitmap" },
  mac: { src: cursorMac, modifier: "vector" },
  ubuntu: { src: cursorUbuntu, modifier: "vector" },
};

/**
 * Picks the image to show on this OS: the custom one if `custom` has one for it, else the built-in.
 * Custom images get no `modifier`, so they show at their natural size.
 */
export function resolveCursorImage(custom?: CursorImageSource): {
  src: string;
  srcset?: string;
  modifier: CursorImage["modifier"] | null;
} {
  const platform: Platform = detectPlatform();
  const customSrc: string | undefined =
    typeof custom === "string" ? custom : custom?.[platform];
  if (customSrc) return { src: customSrc, modifier: null };

  return CURSOR_IMAGES[platform];
}

/**
 * Resolves the OS the browser is running on. `navigator.platform` is deprecated and
 * `userAgentData` isn't supported everywhere (no Safari/Firefox), so this falls back through
 * both before guessing from the UA string.
 */
export function detectPlatform(): Platform {
  const { userAgentData } = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };

  const platformString: string = (
    userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent
  ).toLowerCase();

  if (platformString.includes("mac")) return "mac";
  if (platformString.includes("linux")) return "ubuntu";

  return "windows";
}
