import React from 'react';
import { Inbox } from 'lucide-react';

/** Quiet empty state used inside each dashboard card when it has no data. */
export function EmptyState({ icon: Icon = Inbox, title, text }) {
  return (
    <div className="dash-empty">
      <span className="dash-empty-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <b>{title}</b>
      {text ? <span>{text}</span> : null}
    </div>
  );
}

export default EmptyState;
