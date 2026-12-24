import type * as THREE from "three";

import type { AxisViewName, ViewGizmoHandle } from "../types";
import { htmlToElement } from "../utils";
import { GIZMO_AXES, projectGizmoAxes, resolveGizmoClick } from "./gizmo-axes";
import type { GizmoAxis, GizmoAxisId } from "./gizmo-axes";

/** The part of `BlenderControls` the gizmo uses, typed loosely so the gizmo doesn't import the controls. */
type GizmoControls = {
  attachViewGizmo(handle: ViewGizmoHandle | null): void;
  snapToView(view: AxisViewName): void;
};

export type ViewGizmoOptions = Partial<{
  /** Element the gizmo is appended to, it should be positioned (`relative`, `absolute`...). */
  container: HTMLElement;
}>;

/**
 * Blender's navigation gizmo in plain DOM. JS writes each axis' view-space direction as CSS
 * variables, `blender-controls.css` draws it. Clicking a bubble snaps the controls to that view.
 */
class ViewGizmo implements ViewGizmoHandle {
  public static readonly CONFIG = {
    // ? 3 decimals is under 0.02px of error on the default 32px axis, more is invisible noise in the DOM.
    cssDecimals: 3,
  } as const;

  private readonly root: HTMLDivElement;
  private readonly axisElements = new Map<GizmoAxisId, HTMLElement>();
  private readonly abortController = new AbortController();
  private facingId: GizmoAxisId | null = null;

  /** Rounds `value` to `CONFIG.cssDecimals` for a CSS variable, e.g. `0.999569` → `"1"`. */
  private static toCssNumber(value: number): string {
    const { cssDecimals } = ViewGizmo.CONFIG;
    // ? Back to a number so `toFixed`'s trailing zeros go away ("1.000" → 1), and -0 prints as "0".
    const rounded: number = Number(value.toFixed(cssDecimals));

    return rounded.toString();
  }

  /** One axis: its line and its clickable bubble, the negative ones hollow. */
  private static renderAxis({ id, axis, isPositive }: GizmoAxis): string {
    const negativeModifier: string = isPositive ? "" : "--negative";
    const label: string = `${isPositive ? "" : "-"}${axis.toUpperCase()}`;

    return /* html */ `
      <div class="bc-gizmo__axis bc-gizmo__axis--${axis}" data-axis-id="${id}">
        <span class="bc-gizmo__line ${negativeModifier && `bc-gizmo__line${negativeModifier}`}"></span>
        <button
          type="button"
          class="bc-gizmo__bubble ${negativeModifier && `bc-gizmo__bubble${negativeModifier}`}"
          aria-label="View from ${id.toUpperCase()}"
        >${label}</button>
      </div>
    `;
  }

  constructor(
    private readonly controls: GizmoControls,
    { container = document.body }: ViewGizmoOptions = {},
  ) {
    this.root = htmlToElement<HTMLDivElement>(/* html */ `
      <div class="bc-gizmo">
        ${GIZMO_AXES.map(ViewGizmo.renderAxis).join("")}
      </div>
    `);

    for (const element of this.root.querySelectorAll<HTMLElement>("[data-axis-id]")) {
      this.axisElements.set(element.dataset["axisId"] as GizmoAxisId, element);
    }

    this.root.addEventListener("click", this.onClick, {
      signal: this.abortController.signal,
    });

    container.append(this.root);
    this.controls.attachViewGizmo(this);
  }

  /** Rotates the gizmo to match the camera, the controls call it every frame. */
  public setOrientation(cameraQuaternion: THREE.Quaternion): void {
    this.facingId = null;

    for (const { gizmoAxis, x, y, z, isFacing, isBehind } of projectGizmoAxes(cameraQuaternion)) {
      const element: HTMLElement | undefined = this.axisElements.get(gizmoAxis.id);
      if (!element) continue;

      const { style, classList } = element;
      style.setProperty("--_x", ViewGizmo.toCssNumber(x));
      style.setProperty("--_y", ViewGizmo.toCssNumber(y));
      style.setProperty("--_z", ViewGizmo.toCssNumber(z));
      classList.toggle("bc-gizmo__axis--facing", isFacing);
      classList.toggle("bc-gizmo__axis--behind", isBehind);

      if (isFacing) this.facingId = gizmoAxis.id;
    }

    this.root.classList.toggle("bc-gizmo--aligned", this.facingId !== null);
  }

  /** Moves the gizmo into `container`, which should be positioned (`relative`, `absolute`...). */
  public setContainer(container: HTMLElement): void {
    container.append(this.root);
  }

  public dispose(): void {
    this.controls.attachViewGizmo(null);
    this.abortController.abort();
    this.root.remove();
  }

  // ? One listener on the root instead of one per bubble.
  private onClick = ({ target }: MouseEvent): void => {
    if (!(target instanceof Element)) return;

    const axisId = target.closest<HTMLElement>("[data-axis-id]")?.dataset["axisId"];
    const gizmoAxis: GizmoAxis | undefined = GIZMO_AXES.find(({ id }) => id === axisId);
    if (!gizmoAxis) return;

    this.controls.snapToView(resolveGizmoClick(gizmoAxis, this.facingId));
  };
}

export default ViewGizmo;
