import { vi, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
Object.defineProperty(window, "matchMedia", {
  value: vi.fn(() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })),
  writable: true,
});
window.scrollTo = () => {};
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute("open");
};
// jsdom does not know pointers, and notices can be swiped away.
Element.prototype.setPointerCapture = () => {};
HTMLMediaElement.prototype.load = vi.fn();
class Events {
  addEventListener() {}
  close() {}
}
vi.stubGlobal("EventSource", Events);
