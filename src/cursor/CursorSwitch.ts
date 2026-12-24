import type { VirtualCursorHandle } from "../types";
import type { CursorImageSource } from "./cursor-images";
import DomVirtualCursor from "./DomVirtualCursor";
import type { DomCursorContent } from "./DomVirtualCursor";

/**
 * `true` for the OS-looking cursor, `false` for no built-in cursor, `{ src }` for a custom image,
 * `{ element }` for your own element (the lib still shows, hides and positions it).
 */
export type VirtualCursorOption =
  | boolean
  | { src: CursorImageSource }
  | { element: HTMLElement };

/**
 * Routes the drag's cursor calls to one cursor: an attached one (e.g. a React component) if any, else the
 * built-in one, created on first use. With the built-in disabled and nothing attached, calls do nothing.
 */
class CursorSwitch {
  private attachedHandle: VirtualCursorHandle | null = null;
  private builtIn: DomVirtualCursor | null = null;
  private isBuiltInEnabled: boolean;
  // ? Kept so the built-in, created lazily, starts with the latest image or element.
  private builtInContent: DomCursorContent;

  constructor(option: VirtualCursorOption) {
    this.isBuiltInEnabled = option !== false;
    this.builtInContent = CursorSwitch.toContent(option);
  }

  private static toContent(option: VirtualCursorOption): DomCursorContent {
    if (typeof option !== "object") return {};
    if ("element" in option) return option;

    return { image: option.src };
  }

  /** Uses `handle` instead of the built-in cursor from now on. */
  public attach(handle: VirtualCursorHandle): void {
    this.builtIn?.destroy();
    this.builtIn = null;
    this.attachedHandle = handle;
  }

  /** Replaces the built-in cursor, same values as the constructor's option. Created again on next use. */
  public setBuiltIn(option: VirtualCursorOption): void {
    this.isBuiltInEnabled = option !== false;
    this.builtInContent = CursorSwitch.toContent(option);
    this.builtIn?.destroy();
    this.builtIn = null;
  }

  /** Swaps the built-in cursor's image, `undefined` goes back to the OS-looking one. */
  public setBuiltInImage(image?: CursorImageSource): void {
    this.builtInContent = { image };
    this.builtIn?.setImage(image);
  }

  public show(x: number, y: number): void {
    this.getTarget()?.show(x, y);
  }

  public hide(): void {
    (this.attachedHandle ?? this.builtIn)?.hide();
  }

  public setPosition(x: number, y: number): void {
    this.getTarget()?.setPosition(x, y);
  }

  public destroy(): void {
    this.builtIn?.destroy();
    this.builtIn = null;
    this.attachedHandle = null;
  }

  private getTarget(): VirtualCursorHandle | null {
    if (this.attachedHandle) return this.attachedHandle;
    if (!this.isBuiltInEnabled) return null;

    this.builtIn ??= new DomVirtualCursor(this.builtInContent);
    return this.builtIn;
  }
}

export default CursorSwitch;
