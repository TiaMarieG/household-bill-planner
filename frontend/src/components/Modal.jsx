import { useEffect, useId, useRef } from "react";

/**
 * Modal built on the native <dialog>: the browser traps focus, makes the page behind it inert,
 * and closes it on Escape. Render it only while it should be open; onClose runs however it closes.
 * Mark the element that should receive focus with data-autofocus (React's autoFocus is applied
 * before showModal(), which then moves focus to the first button, so it can't be used here).
 */
export default function Modal({ title, onClose, children, className }) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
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
    <dialog ref={dialogRef} className={["modal", className].filter(Boolean).join(" ")} aria-labelledby={titleId}>
      <header className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={() => dialogRef.current.close()} aria-label="Close">
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
