import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Modal from "./Modal.jsx";

const drag = (target, from, to) => {
  fireEvent.pointerDown(target, { button: 0, clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(target, { clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(target);
};

describe("moving a Modal", () => {
  let box;

  beforeEach(() => {
    box = { left: 300, top: 200, width: 400, height: 300 };
    window.HTMLElement.prototype.setPointerCapture = vi.fn();
    vi.spyOn(window.HTMLDialogElement.prototype, "getBoundingClientRect").mockImplementation(() => box);
    vi.stubGlobal("innerWidth", 1000);
    vi.stubGlobal("innerHeight", 800);
    render(
      <Modal title="Add bill" onClose={vi.fn()}>
        <p>Form</p>
      </Modal>
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.HTMLElement.prototype.setPointerCapture;
  });

  const dialog = () => screen.getByRole("dialog", { name: "Add bill" });
  const title = () => screen.getByRole("heading", { name: "Add bill" });

  it("follows the pointer when dragged by its title, and stops on release", () => {
    drag(title(), [350, 220], [250, 320]);
    expect(dialog()).toHaveStyle({ left: "200px", top: "300px" });

    fireEvent.pointerMove(title(), { clientX: 0, clientY: 0 });
    expect(dialog()).toHaveStyle({ left: "200px", top: "300px" });
  });

  it("stays fully on screen", () => {
    drag(title(), [350, 220], [5000, 5000]);
    expect(dialog()).toHaveStyle({ left: "600px", top: "500px" });

    drag(title(), [350, 220], [-5000, -5000]);
    expect(dialog()).toHaveStyle({ left: "0px", top: "0px" });
  });

  it("comes back on screen when the window shrinks", () => {
    drag(title(), [350, 220], [5000, 5000]);
    vi.stubGlobal("innerWidth", 700);

    fireEvent(window, new Event("resize"));

    expect(dialog()).toHaveStyle({ left: "300px" });
  });

  it("does not move from the form, the Close button, or on a phone", () => {
    drag(screen.getByText("Form"), [350, 400], [100, 100]);
    drag(screen.getByRole("button", { name: "Close" }), [680, 220], [100, 100]);
    vi.stubGlobal("innerWidth", 390);
    drag(title(), [350, 220], [100, 100]);

    expect(dialog().style.left).toBe("");
  });
});
