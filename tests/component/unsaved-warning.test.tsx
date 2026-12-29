// S-046 AC12: the warning before leaving with unsaved work.
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWarning } from "../helpers/paste";

const order: string[] = [];
const onWarn = vi.fn(() => void order.push("warn"));
const confirm = vi.fn<(message?: string) => boolean>();

beforeEach(() => {
  order.length = 0;
  window.history.replaceState(null, ""); // each test starts on a fresh entry
  onWarn.mockClear();
  confirm.mockReset().mockImplementation(() => (order.push("confirm"), false));
  vi.stubGlobal("confirm", confirm);
  vi.spyOn(window.history, "back").mockImplementation(() => {});
  vi.spyOn(window.history, "go").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = async (dirty: boolean) => {
  const { useUnsavedWarning } = await loadWarning();
  return renderHook(({ on }) => useUnsavedWarning(on, onWarn), { initialProps: { on: dirty } });
};
/** True when the browser would ask before closing or reloading. */
const unload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
/** Clicks a link in the app; true when the navigation goes ahead. */
function follow(): boolean {
  const link = document.createElement("a");
  link.href = "/progress";
  const inner = document.createElement("span");
  link.append(inner);
  document.body.append(link);
  let navigated = false;
  link.addEventListener("click", (event) => {
    navigated = !event.defaultPrevented;
    event.preventDefault(); // jsdom cannot navigate
  });
  fireEvent.click(inner);
  link.remove();
  return navigated;
}
/** Submits a form such as "Cerrar sesión"; true when it goes ahead. */
function submit(): boolean {
  const form = document.createElement("form");
  document.body.append(form);
  let sent = false;
  form.addEventListener("submit", (event) => {
    sent = !event.defaultPrevented;
    event.preventDefault();
  });
  fireEvent.submit(form);
  form.remove();
  return sent;
}

describe("S-046 AC12 with nothing unsaved", () => {
  it("AC12 closing, links and forms are not stopped, and no history entry is added", async () => {
    const push = vi.spyOn(window.history, "pushState");
    await mount(false);
    expect(unload()).toBe(false);
    expect(follow()).toBe(true);
    expect(submit()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(onWarn).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("S-046 AC12 with unsaved work", () => {
  it("AC12 closing or reloading asks, after pausing", async () => {
    await mount(true);
    expect(unload()).toBe(true);
    expect(onWarn).toHaveBeenCalled();
  });
  it.each([
    ["a link", follow],
    ["a form such as Cerrar sesión", submit],
  ])("AC12 %s asks first, and staying stops it", async (_n, leave) => {
    await mount(true);
    expect(leave()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["warn", "confirm"]);
  });
  it.each([
    ["a link", follow],
    ["a form", submit],
  ])("AC12 %s goes ahead when the admin chooses to leave", async (_n, leave) => {
    await mount(true);
    confirm.mockReturnValue(true);
    expect(leave()).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
  it("AC12 a button that is not a link does not ask", async () => {
    await mount(true);
    const button = document.createElement("button");
    button.type = "button";
    document.body.append(button);
    fireEvent.click(button);
    expect(confirm).not.toHaveBeenCalled();
  });
  it("AC12 Back asks: staying keeps the page and guards it again", async () => {
    const push = vi.spyOn(window.history, "pushState");
    await mount(true);
    expect(push).toHaveBeenCalledTimes(1);
    fireEvent.popState(window);
    expect(order).toEqual(["warn", "confirm"]);
    expect(window.history.back).not.toHaveBeenCalled();
    expect(window.history.go).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(2);
  });
  it("AC12 Back asks: leaving really goes back", async () => {
    await mount(true);
    confirm.mockReturnValue(true);
    fireEvent.popState(window);
    const back = vi.mocked(window.history.back).mock.calls.length;
    const go = vi.mocked(window.history.go).mock.calls;
    expect(back === 1 || (go.length === 1 && go[0][0] === -1)).toBe(true);
  });
  it("AC12 adds only one history entry while the work stays unsaved", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const hook = await mount(true);
    hook.rerender({ on: true });
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe("S-046 AC12 after a reload", () => {
  it("AC12 the entry added before the reload is used again, so one Back is enough", async () => {
    const push = vi.spyOn(window.history, "pushState");
    await mount(true);
    expect(push).toHaveBeenCalledTimes(1);
    const kept = window.history.state;
    cleanup();
    window.history.replaceState(kept, ""); // a reload keeps the entry's state
    await mount(true);
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe("S-046 AC12 once saved or left", () => {
  it.each([
    [
      "the work is saved",
      (hook: { rerender(p: { on: boolean }): void }) => hook.rerender({ on: false }),
    ],
    ["the screen is gone", (hook: { unmount(): void }) => hook.unmount()],
  ])("AC12 no warning after %s", async (_n, end) => {
    const hook = await mount(true);
    end(hook);
    expect(unload()).toBe(false);
    expect(follow()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
