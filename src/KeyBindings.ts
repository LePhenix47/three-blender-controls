/**
 * Default combo of every action. A combo is an `event.code`, optionally prefixed with `Ctrl+`,
 * `Shift+` or `Ctrl+Shift+`, or modifiers alone for the drag modes.
 */
export const DEFAULT_BINDINGS = {
  toggleProjection: "Numpad5",
  viewFront: "Numpad1",
  // ? Shift instead of Blender's Ctrl: Firefox's Ctrl+1..9 tab switch also fires on numpad digits, and wins.
  viewBack: "Shift+Numpad1",
  viewRight: "Numpad3",
  viewLeft: "Shift+Numpad3",
  viewTop: "Numpad7",
  viewBottom: "Shift+Numpad7",
  orbitLeft: "Numpad4",
  orbitRight: "Numpad6",
  orbitUp: "Numpad8",
  orbitDown: "Numpad2",
  toggleWalk: "Shift+KeyF",
  moveForward: "KeyW",
  moveBack: "KeyS",
  moveLeft: "KeyA",
  moveRight: "KeyD",
  moveUp: "KeyE",
  moveDown: "KeyQ",
  walkSpeedUp: "NumpadAdd",
  walkSpeedDown: "NumpadSubtract",
  // ? Modifiers alone, held while middle-dragging to pick the drag mode (plain drag orbits).
  panDrag: "Shift",
  zoomDrag: "Ctrl",
  dollyDrag: "Ctrl+Shift",
} as const;

export type BlenderAction = keyof typeof DEFAULT_BINDINGS;

/** Combo bound to each action, `""` when unbound. */
export type Bindings = Record<BlenderAction, string>;

type ActionListener = () => void;

/** True while typing in a field, where keys must type text instead of triggering actions. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  return target.isContentEditable || target.matches("input, textarea, select");
}

/** True if `key` names an action, e.g. when reading bindings back from storage. */
export function isBlenderAction(key: string): key is BlenderAction {
  return Object.hasOwn(DEFAULT_BINDINGS, key);
}

/** `event.code`s of the modifier keys themselves, which only ever prefix a combo. */
// ? Held down, these fire again on each OS key repeat like Blender's. Every other action fires once per press.
const REPEATABLE_ACTIONS: ReadonlySet<BlenderAction> = new Set<BlenderAction>([
  "orbitLeft",
  "orbitRight",
  "orbitUp",
  "orbitDown",
]);

// ? Still held with modifiers down, so walk's Shift (fast) and Alt (slow) don't stop the movement.
const MODIFIER_TOLERANT_ACTIONS: ReadonlySet<BlenderAction> = new Set<BlenderAction>([
  "moveForward",
  "moveBack",
  "moveLeft",
  "moveRight",
  "moveUp",
  "moveDown",
]);

type Modifier = "Ctrl" | "Shift" | "Alt";

const MODIFIER_CODES = new Set<string>([
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
]);

/**
 * Keyboard state for the controls: which combo triggers which action, which actions are held.
 * Features subscribe to action names and never read `event.code` themselves.
 */
class KeyBindings {
  private bindings: Bindings;
  private comboToAction = new Map<string, BlenderAction>();

  private readonly listeners = new Map<BlenderAction, ActionListener>();
  // ? Held action → `event.code` that pressed it, so its keyup releases it even if modifiers changed meanwhile.
  private readonly heldActions = new Map<BlenderAction, string>();
  private readonly abortController = new AbortController();

  // ? Updated from every key event, read by features that react to a modifier held alone.
  private readonly heldModifiers = new Set<Modifier>();

  // ? Set by `captureNextCombo`: the next combo pressed goes here instead of triggering an action.
  private onComboCaptured: ((combo: string) => void) | null = null;
  // ? Modifiers held so far while capturing. Committed on release, so Ctrl then Shift gives "Ctrl+Shift".
  private pendingModifierCombo: string | null = null;

  /** Modifiers held during `event` as a combo prefix (`"Ctrl+Shift"`, `"Shift"`, or `""` for none). */
  private static resolveModifiers({
    ctrlKey,
    shiftKey,
  }: Pick<KeyboardEvent, "ctrlKey" | "shiftKey">): string {
    // ? Fixed Ctrl → Shift order, so pressing Shift before Ctrl still yields the same combo string.
    const modifiers: string[] = [];
    if (ctrlKey) modifiers.push("Ctrl");
    if (shiftKey) modifiers.push("Shift");

    return modifiers.join("+");
  }

  /** Turns a `keydown`/`keyup` event into its combo string (`"Ctrl+Shift+Numpad1"`, `"KeyW"`, ...). */
  private static resolveCombo(event: KeyboardEvent): string {
    const modifiers: string = KeyBindings.resolveModifiers(event);
    const { code } = event;

    return modifiers ? `${modifiers}+${code}` : code;
  }

  constructor(bindings: Partial<Bindings> = {}) {
    this.bindings = { ...DEFAULT_BINDINGS };
    this.setBindings(bindings);

    const { signal } = this.abortController;
    window.addEventListener("keydown", this.onKeyDown, { signal });
    window.addEventListener("keyup", this.onKeyUp, { signal });
    // ? Keys released while the page is unfocused never send a keyup.
    window.addEventListener("blur", this.onBlur, { signal });
  }

  /** Fires `listener` each time `action`'s combo goes from released to pressed. One listener per action. */
  public on(action: BlenderAction, listener: ActionListener): void {
    this.listeners.set(action, listener);
  }

  /** Removes `action`'s listener. */
  public off(action: BlenderAction): void {
    this.listeners.delete(action);
  }

  /** True while `action`'s combo is held down. */
  public isHeld(action: BlenderAction): boolean {
    return this.heldActions.has(action);
  }

  /** True while `modifier` is held down. */
  public isModifierHeld(modifier: Modifier): boolean {
    return this.heldModifiers.has(modifier);
  }

  /** Action bound to the modifiers held during a mouse event alone (`"Shift"`, `"Ctrl+Shift"`, ...). */
  public resolveModifierAction(event: MouseEvent): BlenderAction | undefined {
    return this.comboToAction.get(KeyBindings.resolveModifiers(event));
  }

  /** Copy of the current bindings, e.g. to save them. */
  public getBindings(): Bindings {
    return { ...this.bindings };
  }

  /**
   * Replaces several bindings, e.g. restored from storage. Unknown actions and non-string combos
   * are skipped, and a combo already used by another action unbinds that action like `setBinding`.
   */
  public setBindings(bindings: Partial<Bindings>): void {
    for (const [action, combo] of Object.entries(bindings)) {
      if (!isBlenderAction(action) || typeof combo !== "string") {
        console.warn(`KeyBindings: ignored invalid binding "${action}".`);
        continue;
      }

      this.assignCombo(action, combo);
    }

    this.rebuildComboMap();
  }

  /**
   * Binds `combo` to `action`. If another action had that combo, it gets unbound so two actions
   * never share a key, and that action is returned so the caller can update its own UI.
   */
  public setBinding(action: BlenderAction, combo: string): BlenderAction | null {
    const conflictingAction: BlenderAction | null = this.assignCombo(action, combo);
    this.rebuildComboMap();

    return conflictingAction;
  }

  /** Hands the next combo the user presses to `onCaptured` instead of triggering its action, for rebind UIs. */
  public captureNextCombo(onCaptured: (combo: string) => void): void {
    this.onComboCaptured = onCaptured;
    this.pendingModifierCombo = null;
  }

  public dispose(): void {
    this.abortController.abort();
    this.listeners.clear();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    this.trackModifiers(event);

    if (this.onComboCaptured) {
      event.preventDefault();
      this.captureKeyDown(event);
      return;
    }

    if (isEditableTarget(event.target)) return;

    const action: BlenderAction | undefined = this.resolveAction(event);
    if (!action) return;

    event.preventDefault();
    // ? OS key repeat would fire one-shot actions (toggle projection...) over and over.
    if (this.heldActions.has(action) && !REPEATABLE_ACTIONS.has(action)) return;

    this.heldActions.set(action, event.code);
    this.listeners.get(action)?.();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.trackModifiers(event);

    // ? Releasing modifiers with no other key pressed captures the modifiers alone.
    if (this.onComboCaptured && this.pendingModifierCombo) {
      this.finishCapture(this.pendingModifierCombo);
      return;
    }

    // ? By code, not combo: hold W, press Shift, release W gives "Shift+KeyW", which must still release W.
    const { code } = event;
    for (const [action, heldCode] of this.heldActions) {
      if (heldCode === code) this.heldActions.delete(action);
    }
  };

  private onBlur = (): void => {
    this.heldActions.clear();
    this.heldModifiers.clear();
    this.pendingModifierCombo = null;
  };

  /** Action for the pressed combo, else the bare key's action if that one ignores modifiers. */
  private resolveAction(event: KeyboardEvent): BlenderAction | undefined {
    const { comboToAction } = this;
    const action: BlenderAction | undefined = comboToAction.get(KeyBindings.resolveCombo(event));
    if (action) return action;

    const bareAction: BlenderAction | undefined = comboToAction.get(event.code);
    if (!bareAction || !MODIFIER_TOLERANT_ACTIONS.has(bareAction)) return undefined;

    return bareAction;
  }

  /** Mirrors the modifier flags of a key event into `heldModifiers`. */
  private trackModifiers({ ctrlKey, shiftKey, altKey }: KeyboardEvent): void {
    const { heldModifiers } = this;
    const states: Array<[Modifier, boolean]> = [
      ["Ctrl", ctrlKey],
      ["Shift", shiftKey],
      ["Alt", altKey],
    ];

    for (const [modifier, isHeld] of states) {
      if (isHeld) heldModifiers.add(modifier);
      else heldModifiers.delete(modifier);
    }
  }

  /** Captures the pressed combo, or holds a lone modifier back until release. */
  private captureKeyDown(event: KeyboardEvent): void {
    // ? Another modifier could still join (Ctrl then Shift), `onKeyUp` commits on release.
    if (MODIFIER_CODES.has(event.code)) {
      this.pendingModifierCombo = KeyBindings.resolveModifiers(event);
      return;
    }

    this.finishCapture(KeyBindings.resolveCombo(event));
  }

  private finishCapture(combo: string): void {
    const { onComboCaptured } = this;
    this.onComboCaptured = null;
    this.pendingModifierCombo = null;

    onComboCaptured?.(combo);
  }

  /** Binds `combo` to `action`, unbinding and returning the action that had it. Call `rebuildComboMap` after. */
  private assignCombo(action: BlenderAction, combo: string): BlenderAction | null {
    const { bindings } = this;
    const actions = Object.keys(bindings) as BlenderAction[];
    const conflictingAction: BlenderAction | undefined = actions.find(
      (other) => other !== action && combo !== "" && bindings[other] === combo,
    );

    if (conflictingAction) bindings[conflictingAction] = "";
    bindings[action] = combo;

    return conflictingAction ?? null;
  }

  /** Rebuilds the combo → action lookup, skipping unbound actions. */
  private rebuildComboMap(): void {
    const boundEntries = Object.entries(this.bindings).filter(
      ([, combo]) => combo !== "",
    ) as Array<[BlenderAction, string]>;

    this.comboToAction = new Map(
      boundEntries.map(([action, combo]) => [combo, action]),
    );
  }
}

export default KeyBindings;
