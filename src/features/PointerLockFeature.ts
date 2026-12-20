/**
 * Pointer lock base for `MiddleDragNavigator` and `WalkController`: calls `onPointerLockAcquired`
 * and `onPointerLockReleased` when the lock changes.
 *
 * Every subclass hears every lock change, including the ones another subclass asked for, so each
 * hook must check that the lock was its own request.
 */
abstract class PointerLockFeature {
  private readonly lifetimeAbortController = new AbortController();

  // ? Set while this feature's lock request is unanswered, so only the requester hears a refusal.
  private onLockDenied: (() => void) | null = null;

  protected abstract get domElement(): HTMLElement | SVGElement | null;

  protected abstract onPointerLockAcquired(): void;
  protected abstract onPointerLockReleased(): void;

  protected get lifetimeSignal(): AbortSignal {
    return this.lifetimeAbortController.signal;
  }

  private get ownsLock(): boolean {
    const { domElement } = this;

    return domElement !== null && document.pointerLockElement === domElement;
  }

  private readonly onPointerLockChange = (): void => {
    if (this.ownsLock) {
      this.onLockDenied = null;
      this.onPointerLockAcquired();
      return;
    }

    this.onPointerLockReleased();
  };

  private readonly onPointerLockError = (): void => {
    this.handleLockDenied();
  };

  constructor() {
    const { lifetimeSignal: signal } = this;
    document.addEventListener("pointerlockchange", this.onPointerLockChange, { signal });
    // ? Safari's `requestPointerLock()` returns no promise, a refusal only shows up as this event.
    document.addEventListener("pointerlockerror", this.onPointerLockError, { signal });
  }

  /** Asks for pointer lock on `domElement`, `onDenied` runs if the browser refuses. */
  protected requestLock(onDenied: () => void): void {
    const { domElement } = this;
    if (!domElement) {
      onDenied();
      return;
    }

    this.onLockDenied = onDenied;
    // ? Chrome and Firefox report a refusal both here and as `pointerlockerror`, `handleLockDenied` runs it once.
    domElement.requestPointerLock()?.catch(() => this.handleLockDenied());
  }

  /**
   * Stops listening. If the lock is still held, ends this feature's drag or walk first (the
   * release event would arrive after the listeners are gone) and gives the lock back.
   */
  public destroy(): void {
    this.onLockDenied = null;

    if (this.ownsLock) {
      this.onPointerLockReleased();
      document.exitPointerLock();
    }

    this.lifetimeAbortController.abort();
  }

  private handleLockDenied(): void {
    const { onLockDenied } = this;
    if (!onLockDenied) return;

    this.onLockDenied = null;
    console.warn(`${this.constructor.name}: pointer lock request was denied.`);
    onLockDenied();
  }
}

export default PointerLockFeature;
