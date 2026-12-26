import { useEffect, useId, useRef, useState } from "react";

const PHONE_WIDTH = 640;

/** The nearest spot to left/top where the whole dialog is on screen, so its buttons can always be reached. */
function keepOnScreen(dialog, { left, top }) {
  const { width, height } = dialog.getBoundingClientRect();
  return {
    left: Math.max(0, Math.min(left, window.innerWidth - width)),
    top: Math.max(0, Math.min(top, window.innerHeight - height)),
  };
}

/**
 * Lets a centered dialog be dragged by its header. Returns the style that places it (undefined until it is moved)
 * and the header's pointer handlers. A moved dialog is nudged back on screen if it grows or the window shrinks.
 * Phones are left alone, since the dialog already fills the screen there.
 */
function useDraggable(dialogRef) {
  const [position, setPosition] = useState(null);
  const gripRef = useRef(null);
  const moved = position !== null;

  useEffect(() => {
    if (!moved) return undefined;
    const settle = () =>
      setPosition((current) => {
        const next = keepOnScreen(dialogRef.current, current);
        return next.left === current.left && next.top === current.top ? current : next;
      });
    const observer = new ResizeObserver(settle);
    observer.observe(dialogRef.current);
    window.addEventListener("resize", settle);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", settle);
    };
  }, [dialogRef, moved]);

  const release = () => {
    gripRef.current = null;
  };

  return {
    style: moved ? { ...position, right: "auto", bottom: "auto", margin: 0 } : undefined,
    handlers: {
      onPointerDown: (event) => {
        if (event.button !== 0 || window.innerWidth <= PHONE_WIDTH || event.target.closest("button")) return;
        const box = dialogRef.current.getBoundingClientRect();
        gripRef.current = { x: event.clientX - box.left, y: event.clientY - box.top };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event) => {
        const grip = gripRef.current;
        if (!grip) return;
        setPosition(keepOnScreen(dialogRef.current, { left: event.clientX - grip.x, top: event.clientY - grip.y }));
      },
      onPointerUp: release,
      onPointerCancel: release,
    },
  };
}

/**
 * Modal built on the native <dialog>: the browser traps focus, makes the page behind it inert,
 * and closes it on Escape. Render it only while it should be open; onClose runs however it closes.
 * Mark the element that should receive focus with data-autofocus (React's autoFocus is applied
 * before showModal(), which then moves focus to the first button, so it can't be used here).
 * Dragging the header moves it; it opens centered each time.
 */
export default function Modal({ title, onClose, children, className }) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const drag = useDraggable(dialogRef);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    const handleClose = () => onCloseRef.current();
    dialog.addEventListener("close", handleClose);
    dialog.showModal();
    dialog.querySelector("[data-autofocus]")?.focus();
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={["modal", className].filter(Boolean).join(" ")}
      style={drag.style}
      aria-labelledby={titleId}
    >
      <header className="modal-header" {...drag.handlers}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={() => dialogRef.current.close()} aria-label="Close">
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
