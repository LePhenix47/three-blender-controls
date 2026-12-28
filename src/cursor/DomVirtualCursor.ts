import type { VirtualCursorHandle } from "../types";
import { htmlToElement } from "../utils";
import { resolveCursorImage } from "./cursor-images";
import type { CursorImageSource } from "./cursor-images";

/** What the built-in cursor shows: an image (OS-looking by default) or your own element. */
export type DomCursorContent =
  | { image?: CursorImageSource }
  | { element: HTMLElement };

/**
 * Built-in virtual cursor: one fixed element styled by `blender-controls.css`. By default an `<img>`
 * on `document.body` with the OS-looking cursor, or a custom image, or any element you give it.
 * Either way it only adds the `bc-cursor` class and sets `--bc-cursor-x/y`.
 */
class DomVirtualCursor implements VirtualCursorHandle {
  private readonly element: HTMLElement;
  // ? A given element may already sit in the page, so `destroy` only removes what this class added.
  private readonly isOwnElement: boolean;

  /** Rounds a CSS px value to the nearest physical pixel. */
  // ? Pointer and canvas offsets can be fractional, and a bitmap drawn between pixels gets resampled and blurred.
  private static snapToDevicePixel(value: number): number {
    const { devicePixelRatio } = window;
    return Math.round(value * devicePixelRatio) / devicePixelRatio;
  }

  constructor(content: DomCursorContent = {}) {
    if ("element" in content) {
      const { element } = content;
      this.element = element;
      this.isOwnElement = !element.isConnected;
      element.classList.add("bc-cursor");
      element.hidden = true;
    } else {
      this.element = htmlToElement<HTMLImageElement>(
        /* html */ `<img class="bc-cursor" alt="" hidden>`,
      );
      this.isOwnElement = true;
      this.setImage(content.image);
    }

    if (this.isOwnElement) document.body.append(this.element);
  }

  /** Swaps the image, `undefined` goes back to the OS-looking one. Does nothing on a custom element. */
  public setImage(image?: CursorImageSource): void {
    const { element } = this;
    if (!(element instanceof HTMLImageElement)) {
      console.warn(
        "DomVirtualCursor: setImage() needs the built-in <img>, not a custom element.",
      );
      return;
    }

    const { src, srcset = "", modifier } = resolveCursorImage(image);
    // ? Set as properties, not in the template, so a custom URL is never parsed as HTML.
    // ? Cleared for custom images, or the browser would keep picking a built-in frame over `src`.
    element.srcset = srcset;
    element.src = src;
    // ? Built-in images get their platform sizing, custom ones keep their natural size.
    element.className = modifier ? `bc-cursor bc-cursor--${modifier}` : "bc-cursor";
  }

  public show(x: number, y: number): void {
    this.element.hidden = false;
    this.setPosition(x, y);
  }

  public hide(): void {
    this.element.hidden = true;
  }

  public setPosition(x: number, y: number): void {
    const { style } = this.element;
    const { snapToDevicePixel } = DomVirtualCursor;
    style.setProperty("--bc-cursor-x", `${snapToDevicePixel(x)}px`);
    style.setProperty("--bc-cursor-y", `${snapToDevicePixel(y)}px`);
  }

  public destroy(): void {
    const { element } = this;

    if (this.isOwnElement) {
      element.remove();
      return;
    }

    // ? Hands the element back the way it came, apart from staying hidden.
    element.classList.remove("bc-cursor");
    element.style.removeProperty("--bc-cursor-x");
    element.style.removeProperty("--bc-cursor-y");
  }
}

export default DomVirtualCursor;
