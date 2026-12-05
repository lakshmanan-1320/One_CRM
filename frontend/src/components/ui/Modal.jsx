import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Themed modal / side drawer. Closes on Esc and backdrop click, moves focus
 * into the dialog and returns it to the opener on close.
 *
 * size: "md" (default) | "lg" | "xl"; drawer: slide-in panel on the right.
 */
export function Modal({ open = true, onClose, title, subtitle, children, footer, size = 'md', drawer = false, labelledBy, closeOnBackdrop = true }) {
  const dialogRef = useRef(null);
  // Callers often pass a new onClose each render; read it through a ref so the
  // focus effect runs only when the dialog opens.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    const first = dialogRef.current?.querySelector('input, select, textarea, button:not([data-modal-close])');
    (first || dialogRef.current)?.focus?.();
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, [open]);

  if (!open) return null;

  const titleId = labelledBy || 'ui-modal-title';

  return createPortal(
    <div
      className={`ui-scrim ${drawer ? 'ui-scrim--drawer' : ''}`}
      onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose?.(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={`ui-modal ${size !== 'md' ? `ui-modal--${size}` : ''} ${drawer ? 'ui-drawer' : ''}`}
      >
        {(title || onClose) && (
          <div className="ui-modal-head">
            <div>
              {title && <h2 id={titleId}>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            {onClose && (
              <button type="button" data-modal-close className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            )}
          </div>
        )}
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer(props) {
  return <Modal {...props} drawer />;
}

export default Modal;
