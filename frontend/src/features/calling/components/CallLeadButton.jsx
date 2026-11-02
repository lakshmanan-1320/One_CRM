/**
 * frontend/src/features/calling/components/CallLeadButton.jsx
 *
 * Phone icon on a lead (Leads list rows and the lead page). Shown to team
 * members who can make calls once Calling is on. When online it calls the lead
 * straight away; otherwise it opens the softphone with the number filled in.
 */

import React from 'react';
import { Phone } from 'lucide-react';
import { toast } from 'react-toastify';
import { useCallingStore } from '../store/useCallingStore';
import { useSoftphoneStore } from '../store/useSoftphoneStore';

const DEFAULT_CLASS = 'p-1.5 rounded-lg transition';

export default function CallLeadButton({ lead, className = DEFAULT_CLASS, label = null }) {
  const status = useCallingStore((s) => s.status);
  const phase = useSoftphoneStore((s) => s.phase);
  const placeCall = useSoftphoneStore((s) => s.placeCall);
  const openPanel = useSoftphoneStore((s) => s.openPanel);

  if (!status?.canCall) return null;

  const hasPhone = Boolean(lead?.phone);
  const busy = ['dialing', 'on_call', 'ringing_in', 'wrap_up'].includes(phase);
  const title = !hasPhone ? 'No phone number saved for this lead'
    : busy ? 'You are on a call'
      : phase === 'ready' ? `Call ${lead.name}` : 'Open the softphone to call';

  const onClick = async () => {
    if (phase !== 'ready') {
      openPanel(lead.phone);
      if (phase === 'paused') toast.info('Resume in the softphone to call.');
      else if (!busy) toast.info('Go online in the softphone, then select Call.');
      return;
    }
    const result = await placeCall({ leadId: lead?.lead_id || lead?.id, name: lead.name, phone: lead.phone });
    if (!result.success && result.error) toast.error(result.error);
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
