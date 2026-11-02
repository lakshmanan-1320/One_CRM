/**
 * frontend/src/features/calling/components/PhoneBar.jsx
 *
 * Header items for team members who can make calls: "Calls today" and the
 * softphone status (Not ready / Ready / On a call…), which opens the softphone.
 * Also mounts the floating Softphone itself.
 */

import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Phone, PhoneCall } from 'lucide-react';
import { useCallingStore } from '../store/useCallingStore';
import { useSoftphoneStore } from '../store/useSoftphoneStore';
import Softphone, { PHASE_LABEL, phaseTone } from './Softphone';
import '../calling.css';

export default function PhoneBar() {
  const status = useCallingStore((s) => s.status);
  const fetchStatus = useCallingStore((s) => s.fetchStatus);
  const phase = useSoftphoneStore((s) => s.phase);
  const togglePanel = useSoftphoneStore((s) => s.togglePanel);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  if (!status?.enabled || !status.access?.call || status.status !== 'active') return null;

  const connectedLines = (status.lines || []).filter((l) => l.connected && !l.needsReconnect);
  if (!connectedLines.length) {
    return (
      <Link to="/module/profile" className="phone-bar-status" title="Connect your phone line to start calling" style={{ textDecoration: 'none' }}>
        <span className="dot" /><Phone size={15} /><span className="label">Connect phone</span>
      </Link>
    );
  }

  const tone = phaseTone(phase);
  const stateClass = tone === 'busy' ? 'on-call' : tone;

  return (
    <div className="phone-bar">
      <span className="phone-chip" title="Calls you made or received today">
        <PhoneCall size={14} /> {status.callsToday ?? 0} Calls today
      </span>
      <button type="button" className={`phone-bar-status ${stateClass}`} onClick={togglePanel} aria-label="Open softphone">
        <span className="dot" />
        {phase === 'connecting' ? <Loader2 size={15} className="call-spin" /> : <Phone size={15} />}
        <span className="label">{PHASE_LABEL[phase]}</span>
      </button>
      <Softphone connectedLines={connectedLines} />
    </div>
  );
}
