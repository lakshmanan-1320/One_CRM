import React from 'react';
import { Inbox } from 'lucide-react';

/** Designed empty state for cards, tables and panels. */
export function UiEmpty({ icon: Icon = Inbox, title, text, action }) {
  return (
    <div className="ui-empty">
      <span className="ui-empty-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
      {title && <b>{title}</b>}
      {text && <span>{text}</span>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

export default UiEmpty;
