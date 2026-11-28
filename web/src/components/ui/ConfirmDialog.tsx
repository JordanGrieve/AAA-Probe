"use client";

// A question before something that can't be undone (globals.css, "Dialogs"): a native modal
// <dialog>, so the page behind is inert, Escape answers "no" and focus goes back to the button
// that opened it. The safe answer comes first and has focus; the other says what it does.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";

interface Props {
  open: boolean;
  /** The question, as the dialog's heading and name. */
  title: string;
  /** What happens, in a sentence or two. */
  children: ReactNode;
  /** The words on the button that does it ("Forget the changes"). */
  confirmLabel: string;
  /** The words on the button that leaves things as they are ("Keep the changes"). */
  cancelLabel: string;
  /**
   * Called once the dialog has shut and focus is back on the page, so it may move focus on
   * (the button that opened the dialog may be about to go).
   */
  onConfirm: () => void;
  /** Called for the cancel button and for Escape. */
  onCancel: () => void;
}

const CONFIRMED = "confirm";

export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();

  // showModal() is what makes it modal (the page behind inert, the top layer); the open
  // attribute alone would not.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.returnValue = "";
      element.showModal();
      // The safe answer has focus, whatever the browser would pick.
      cancel.current?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      // Every way of shutting it (either button, Escape) ends here, after the browser has put
      // focus back on the page.
      onClose={(event) => {
        if (event.currentTarget.returnValue === CONFIRMED) onConfirm();
        else onCancel();
      }}
    >
      <h2 id={`${id}-title`} className="confirm-title">
        {title}
      </h2>
      <div id={`${id}-body`}>{children}</div>
      <p className="confirm-buttons">
        <Button ref={cancel} onClick={() => dialog.current?.close()}>
          {cancelLabel}
        </Button>
        <Button variant="primary" onClick={() => dialog.current?.close(CONFIRMED)}>
          {confirmLabel}
        </Button>
      </p>
    </dialog>
  );
}
