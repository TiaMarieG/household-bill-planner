import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

/** Install a controllable matchMedia, which jsdom does not provide. */
export function mockSystemTheme(prefersDark) {
  const listeners = new Set();
  const media = {
    matches: prefersDark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  window.matchMedia = vi.fn(() => media);
  return {
    change(nextPrefersDark) {
      media.matches = nextPrefersDark;
      listeners.forEach((listener) => listener({ matches: nextPrefersDark }));
    },
  };
}

/** jsdom has no layout, so ResizeObserver never fires there; a stand-in lets components that observe size render. */
class StillResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= StillResizeObserver;

/** jsdom lacks <dialog> modal support; mimic the parts the app relies on: open, close event, Escape. */
function installDialogPolyfill() {
  const proto = window.HTMLDialogElement.prototype;
  if (proto.showModal) return;
  proto.showModal = function showModal() {
    this.setAttribute("open", "");
    this._onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      const cancel = new Event("cancel", { cancelable: true });
      this.dispatchEvent(cancel);
      if (!cancel.defaultPrevented) this.close();
    };
    document.addEventListener("keydown", this._onKeyDown);
    this.querySelector("button, input, select, textarea")?.focus();
  };
  proto.close = function close() {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    document.removeEventListener("keydown", this._onKeyDown);
    this.dispatchEvent(new Event("close"));
  };
}

installDialogPolyfill();

beforeEach(() => {
  mockSystemTheme(false);
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  cleanup();
});
