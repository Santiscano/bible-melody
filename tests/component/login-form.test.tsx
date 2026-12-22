// S-018 AC3 AC10 AC11 (UI side): the login form. The action is a stand-in; the Spanish copy and the
// accessibility of the form are what is under test. The real action is proved in auth-login.test.ts.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/app/login/LoginForm";

const loginAction = vi.fn<(previous: unknown, data: FormData) => Promise<unknown>>();
vi.mock("@/app/login/actions", () => ({
  loginAction: (p: unknown, d: FormData) => loginAction(p, d),
}));

beforeEach(() => loginAction.mockReset());
afterEach(cleanup);

const email = () => screen.getByLabelText(/correo/i) as HTMLInputElement;
const password = () => screen.getByLabelText(/contraseña/i) as HTMLInputElement;
const submit = () => screen.getByRole("button", { name: /entrar|iniciar sesión|ingresar/i });

describe("S-018 AC3 the login screen (Spanish, accessible)", () => {
  it("AC3 has labelled email and password fields with the right input types and autocomplete", () => {
    render(<LoginForm />);
    expect(email().type).toBe("email");
    expect(email().required).toBe(true);
    expect(email().autocomplete).toBe("username");
    expect(password().type).toBe("password");
    expect(password().required).toBe(true);
    expect(password().autocomplete).toBe("current-password");
    expect(email().name).toBe("email");
    expect(password().name).toBe("password");
  });
  it("AC3 has a submit button and the visible copy is Spanish", () => {
    render(<LoginForm />);
    expect(submit()).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(sign in|log in|password|email|submit)\b/i);
  });
  it("AC3 AC9 carries the return path in a hidden `next` field (only when given)", async () => {
    loginAction.mockResolvedValue({ ok: false, code: "invalidCredentials" });
    const user = userEvent.setup();
    render(<LoginForm next="/songs/new" />);
    await user.type(email(), "admin@example.test");
    await user.type(password(), "an invented password 42");
    await user.click(submit());
    await waitFor(() => expect(loginAction).toHaveBeenCalledTimes(1));
    expect(loginAction.mock.calls[0][1].get("next")).toBe("/songs/new");
    cleanup();
    loginAction.mockClear();
    render(<LoginForm />);
    await user.type(email(), "admin@example.test");
    await user.type(password(), "x{enter}");
    await waitFor(() => expect(loginAction).toHaveBeenCalledTimes(1));
    expect(loginAction.mock.calls[0][1].get("next") ?? "").toBe("");
  });
  it("AC3 can be used with the keyboard only: type, Tab, type, Enter submits", async () => {
    loginAction.mockResolvedValue({ ok: false, code: "invalidCredentials" });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.tab();
    expect(document.activeElement).toBe(email());
    await user.keyboard("admin@example.test");
    await user.tab();
    expect(document.activeElement).toBe(password());
    await user.keyboard("an invented password 42{Enter}");
    await waitFor(() => expect(loginAction).toHaveBeenCalledTimes(1));
    const data = loginAction.mock.calls[0][1];
    expect(data.get("email")).toBe("admin@example.test");
    expect(data.get("password")).toBe("an invented password 42");
  });
  it("AC3 shows a pending state and blocks a second submit while the action runs", async () => {
    let finish: (value: unknown) => void = () => {};
    loginAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(email(), "admin@example.test");
    await user.type(password(), "an invented password 42");
    await user.click(submit());
    await waitFor(() => expect((submit() as HTMLButtonElement).disabled).toBe(true));
    expect(
      submit().getAttribute("aria-busy") === "true" ||
        /entrando|ingresando|\.\.\.|…/i.test(submit().textContent ?? ""),
    ).toBe(true);
    await user.click(submit());
    expect(loginAction).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: false, code: "invalidCredentials" }));
    await waitFor(() => expect((submit() as HTMLButtonElement).disabled).toBe(false));
  });
});

describe("S-018 AC10 AC11 the error messages", () => {
  async function failWith(result: unknown) {
    loginAction.mockResolvedValue(result);
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(email(), "admin@example.test");
    await user.type(password(), "an invented password 42");
    await user.click(submit());
    return screen.findByRole("alert");
  }
  it("AC10 a wrong password or unknown email says 'Correo o contraseña incorrectos'", async () => {
    expect((await failWith({ ok: false, code: "invalidCredentials" })).textContent).toContain(
      "Correo o contraseña incorrectos",
    );
  });
  it("AC11 too many attempts says to wait a few minutes", async () => {
    expect((await failWith({ ok: false, code: "rateLimited" })).textContent).toMatch(
      /demasiados intentos, espera unos minutos/i,
    );
  });
  it("AC10 a server error has its own Spanish message and never the credentials message", async () => {
    const alert = await failWith({ ok: false, code: "serverError" });
    expect(alert.textContent).not.toContain("Correo o contraseña incorrectos");
    expect(alert.textContent?.trim().length).toBeGreaterThan(0);
  });
  it("AC10 the message is announced to assistive technology (role alert)", async () => {
    const alert = await failWith({ ok: false, code: "invalidCredentials" });
    expect(alert.getAttribute("role")).toBe("alert");
  });
  it("AC12 the typed password is not echoed back into the page after an error", async () => {
    await failWith({ ok: false, code: "invalidCredentials" });
    expect(document.body.innerHTML).not.toContain("an invented password 42");
  });
});
