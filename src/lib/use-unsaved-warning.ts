// Warns before unsaved work is lost: close/reload, links, form submits and Back (S-046 AC12).
// A form that is part of the unsaved work itself opts out with `data-keeps-work`.
import { useEffect, useRef } from "react";
import { es } from "@/i18n/es";

/** Markers kept in `history.state`. Next.js adds its own fields to the same object. */
type Marks = { unsavedBase?: string; unsavedGuard?: string } | null;

type Guard = { id: string; stopSkipping?: () => void };

/**
 * Once the warning is off, the extra history entry is still there. Going Back from it lands on the
 * entry under it (the same page): go back once more so that press is not wasted. It is done when the
 * user presses Back, not at cleanup, so it cannot race a navigation that follows a save.
 */
function skipBaseEntry(id: string): () => void {
  const onPopState = (event: PopStateEvent) => {
    const marks = event.state as Marks;
    if (marks?.unsavedBase !== id || marks.unsavedGuard === id) return;
    stop();
    event.stopImmediatePropagation();
    window.history.back();
  };
  const stop = () => window.removeEventListener("popstate", onPopState, true);
  window.addEventListener("popstate", onPopState, true);
  return stop;
}

/** The link a click would follow in this tab, leaving the page; null for anything else. */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
  if (!link || link.hasAttribute("download")) return null;
  if (link.target && link.target !== "_self") return null;
  if (link.protocol !== "http:" && link.protocol !== "https:") return null;
  const samePage = link.href.split("#")[0] === window.location.href.split("#")[0];
  return samePage && link.href.includes("#") ? null : link;
}

export function useUnsavedWarning(dirty: boolean, onWarn: () => void): void {
  const warnRef = useRef(onWarn);
  const guardRef = useRef<Guard | null>(null);

  useEffect(() => {
    warnRef.current = onWarn;
  }, [onWarn]);

  useEffect(() => {
    if (!dirty) return;
    // After a reload the extra entry is still there, with its id: use it again.
    const guard = (guardRef.current ??= {
      id: (window.history.state as Marks)?.unsavedGuard ?? Math.random().toString(36).slice(2),
    });
    guard.stopSkipping?.();
    const { id } = guard;
    const hash = window.location.hash;
    let leaving = false;
    let leftByBack = false;

    // No URL argument: Next.js copies its router state to the entry and does not navigate.
    const pushGuard = () => window.history.pushState({ unsavedGuard: id }, "");
    if ((window.history.state as Marks)?.unsavedGuard !== id) {
      window.history.replaceState({ ...window.history.state, unsavedBase: id }, "");
      pushGuard();
    }

    // If the user chose to leave but is still here and keeps working, guard again.
    const rearm = () => {
      leaving = false;
    };
    const leave = () => {
      leaving = true;
      window.addEventListener("pointerdown", rearm, { capture: true, once: true });
      window.addEventListener("keydown", rearm, { capture: true, once: true });
    };
    const confirmLeave = () => {
      warnRef.current();
      return window.confirm(es.songsAdd.unsavedWarning);
    };
    const askBefore = (event: Event) => {
      if (confirmLeave()) return leave();
      event.preventDefault();
      event.stopPropagation();
    };

    const onClick = (event: MouseEvent) => {
      if (!leaving && leavingLink(event)) askBefore(event);
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (leaving || form.hasAttribute("data-keeps-work")) return;
      if (form.method === "dialog" || (form.target && form.target !== "_self")) return;
      askBefore(event);
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving) return;
      warnRef.current();
      event.preventDefault();
      event.returnValue = true;
    };
    // Capture: on `window` this runs before the Next.js router's own popstate listener.
    const onPopState = (event: PopStateEvent) => {
      if (leaving) return;
      // Arriving at the extra entry, or moving to an anchor, is not leaving.
      if ((event.state as Marks)?.unsavedGuard === id || window.location.hash !== hash) return;
      event.stopImmediatePropagation();
      if (!confirmLeave()) return pushGuard();
      leave();
      leftByBack = true;
      window.history.back();
    };

    window.addEventListener("click", onClick, true);
    window.addEventListener("submit", onSubmit, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState, true);
      window.removeEventListener("pointerdown", rearm, true);
      window.removeEventListener("keydown", rearm, true);
      if (!leftByBack) guard.stopSkipping = skipBaseEntry(id);
    };
  }, [dirty]);
}
