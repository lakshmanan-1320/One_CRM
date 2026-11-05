/**
 * frontend/src/features/calling/components/CallLeadButton.jsx
 *
 * Phone icon on a lead (Leads list rows and the lead page). Shown to team
 * members who can make calls once Calling is on. Clicking it opens the softphone
 * dialer pre-filled with the lead's number and ready to call.
 */

import React from 'react';
import { Phone } from 'lucide-react';
import { useCallingStore } from '../store/useCallingStore';
import { useSoftphoneStore } from '../store/useSoftphoneStore';

const DEFAULT_CLASS = 'p-1.5 rounded-lg transition';

export default function CallLeadButton({ lead, className = DEFAULT_CLASS, label = null }) {
  const status = useCallingStore((s) => s.status);
  const phase = useSoftphoneStore((s) => s.phase);
  const openPanel = useSoftphoneStore((s) => s.openPanel);
  const goOnline = useSoftphoneStore((s) => s.goOnline);
  const selectedLineId = useSoftphoneStore((s) => s.selectedLineId);

  if (!status?.canCall) return null;

  const hasPhone = Boolean(lead?.phone);
  const busy = ['dialing', 'on_call', 'ringing_in', 'wrap_up'].includes(phase);
  const title = !hasPhone
    ? 'No phone number saved for this lead'
    : busy
      ? 'You are on a call'
      : `Call ${lead.name || lead.phone}`;

  const onClick = (e) => {
    e.stopPropagation();
    if (!hasPhone || busy) return;

    // 1. Open the dialer popup with the lead's number and info
    openPanel({
      leadId: lead?.lead_id || lead?.id,
      name: lead.name,
      phone: lead.phone,
    });

    // 2. If softphone is offline, initiate connection so it shows "Connecting..."
    if (phase === 'offline' || phase === 'error') {
      goOnline(selectedLineId || '');
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!hasPhone || busy}
      title={title}
      aria-label={title}
      className={`${className} ${hasPhone && !busy ? 'text-gray-500 hover:text-green-600 hover:bg-green-50' : 'text-gray-300 cursor-not-allowed'}`}
    >
      <Phone size={16} />{label && <span style={{ marginLeft: 6 }}>{label}</span>}
    </button>
  );
}
