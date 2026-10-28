/**
 * frontend/src/features/sms/components/SmsStatus.jsx
 *
 * Plain-language labels for SMS setup and message statuses.
 */

import React from 'react';

export const SETUP_STATUS = {
  not_set_up: { label: 'Not set up', tone: 'gray' },
  draft: { label: 'Not checked', tone: 'gray' },
  error: { label: 'Needs attention', tone: 'red' },
  validated: { label: 'Ready to turn on', tone: 'blue' },
  active: { label: 'On', tone: 'green' },
  suspended: { label: 'Paused', tone: 'amber' },
  not_enabled: { label: 'Not included', tone: 'gray' },
  unavailable: { label: 'Unavailable', tone: 'gray' },
};

export const MESSAGE_STATUS = {
  queued: { label: 'Sending', tone: 'blue' },
  sent: { label: 'Sent', tone: 'blue' },
  delivered: { label: 'Delivered', tone: 'green' },
  failed: { label: 'Not delivered', tone: 'red' },
  rejected: { label: 'Blocked', tone: 'red' },
  unknown: { label: 'No delivery report', tone: 'gray' },
};

export function SetupStatusPill({ status }) {
  const meta = SETUP_STATUS[status] || SETUP_STATUS.not_set_up;
  return <span className={`sms-pill tone-${meta.tone}`}>{meta.label}</span>;
}

export function MessageStatusPill({ status }) {
  const meta = MESSAGE_STATUS[status] || { label: status || 'Unknown', tone: 'gray' };
  return <span className={`sms-pill tone-${meta.tone}`}>{meta.label}</span>;
}

/** Template text with ##value## placeholders highlighted. */
export function TemplateText({ body, labels = {} }) {
  const parts = String(body || '').split(/(##\s*[A-Za-z0-9_]+\s*##)/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = /^##\s*([A-Za-z0-9_]+)\s*##$/.exec(part);
        return match
          ? <span key={index} className="sms-var">{labels[match[1]] || match[1]}</span>
          : <React.Fragment key={index}>{part}</React.Fragment>;
      })}
    </>
  );
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Number of SMS parts the text will use (GSM 160/153, Unicode 70/67). */
export function smsParts(text) {
  const value = String(text || '');
  if (!value) return 0;
  const unicode = /[^\x00-\x7F₹€]/.test(value);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return value.length <= single ? 1 : Math.ceil(value.length / multi);
}
