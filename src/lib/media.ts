/** Plays, telling a broken file apart from harmless rejections (autoplay rules, a quick pause). */
export function playAudio(audio: HTMLAudioElement, onBroken: () => void): void {
  audio.play().catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "NotSupportedError") onBroken();
  });
}

// :focus-visible cannot tell us this: browsers turn it on as soon as any key goes down.
let focusedByPointer = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => (focusedByPointer = true), true);
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Tab") focusedByPointer = false;
    },
    true,
  );
}

/**
 * True when a key press belongs to the focused control. A control focused with the mouse does not
 * keep the keyboard, so Space still plays after clicking a button. An open menu keeps every key.
 */
export function controlOwnsKey(event: KeyboardEvent): boolean {
  if (document.querySelector("dialog[open]")) return true;
  const control =
    event.target instanceof Element && event.target.closest("button, a, input, [role=button]");
  if (!control || focusedByPointer) return false;
  if (event.key === " " || event.key === "Enter") return true;
  return control instanceof HTMLInputElement && event.key.startsWith("Arrow");
}
