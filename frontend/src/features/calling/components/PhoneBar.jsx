/**
 * frontend/src/features/calling/components/PhoneBar.jsx
 *
 * Header items for team members who can make calls: "Calls today",
 * the softphone status (Not ready / Ready / On a call…), and
 * the active Caller ID Selector popup matching the reference screen.
 * Also mounts the floating Softphone itself.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Phone, PhoneCall } from 'lucide-react';
import { toast } from 'react-toastify';
import { useCallingStore } from '../store/useCallingStore';
import { useSoftphoneStore } from '../store/useSoftphoneStore';
import Softphone, { PHASE_LABEL, phaseTone } from './Softphone';
import '../calling.css';

export default function PhoneBar() {
  const status = useCallingStore((s) => s.status);
  const fetchStatus = useCallingStore((s) => s.fetchStatus);
  const {
    phase,
    line,
    selectedLineId,
    setSelectedLineId,
    switchLine,
    goOnline,
    setPaused,
    togglePanel,
    openPanel,
  } = useSoftphoneStore();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    fetchStatus();
    // Auto-reconnect if the agent was previously online before refreshing the page
    const wasOnline = (() => {
      try { return sessionStorage.getItem('tcn_agent_online') === 'true'; } catch (_) { return false; }
    })();
    if (wasOnline && phase === 'offline') {
      goOnline();
    }
  }, [fetchStatus]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    if (dropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dropdownOpen]);

  if (!status?.enabled || !status.access?.call || status.status !== 'active') return null;

  const allLines = status.lines || [];
  if (!allLines.length) {
    return (
      <div className="phone-bar-status" title="Your phone line has not been configured yet. Please contact your Super Admin." style={{ cursor: 'default' }}>
        <span className="dot" /><Phone size={14} /><span className="label">Phone not configured</span>
      </div>
    );
  }

  // Active line
  const activeLine =
    line ||
    allLines.find((l) => l.lineId === selectedLineId) ||
    allLines.find((l) => l.isDefault) ||
    allLines[0];

  const tone = phaseTone(phase);
  const stateClass = tone === 'busy' ? 'on-call' : (tone === 'error' ? 'call-error' : tone);

  return (
    <div className="phone-bar">
      {/* 1. Calls Today Pill */}
      <span className="phone-chip" title="Calls you made or received today">
        <PhoneCall size={14} /> {status.callsToday ?? 0} Calls today
      </span>

      {/* 2. Softphone Status Pill (Not ready / Ready / On a call...) */}
      <button
        type="button"
        className={`phone-bar-status ${stateClass}`}
        onClick={togglePanel}
        title={`Status: ${PHASE_LABEL[phase]} • Click to toggle dialer`}
        aria-label="Softphone status"
      >
        <span className="dot" />
        {phase === 'connecting' ? (
          <Loader2 size={14} className="call-spin" />
        ) : (
          <Phone size={14} />
        )}
        <span className="label">{PHASE_LABEL[phase]}</span>
      </button>

      {/* 3. Dedicated Caller ID Selector Pill (Matching Reference Images 3 & 4) */}
      <div className="phone-caller-dropdown" ref={dropdownRef}>
        <button
          type="button"
          className="phone-caller-trigger"
          onClick={() => setDropdownOpen((v) => !v)}
          title={`Outbound Caller ID: ${activeLine?.callerId || 'None'} • Click to change`}
          aria-label="Select Caller ID"
        >
          <Phone size={14} style={{ color: 'var(--pa-accent-fg, #FF5C00)' }} />
          <span className="phone-caller-text">{activeLine?.callerId || 'Select Caller ID'}</span>
          <ChevronDown
            size={13}
            className="phone-caller-chevron"
            style={{ transform: dropdownOpen ? 'rotate(180deg)' : 'none' }}
          />
        </button>

        {dropdownOpen && (
          <div className="phone-caller-menu">
            <div className="phone-caller-menu-title">Select Caller ID</div>
            <label className="phone-caller-menu-label">Caller ID</label>
            <select
              className="phone-caller-select"
              value={selectedLineId || activeLine?.lineId || ''}
              onChange={async (e) => {
                const newLineId = e.target.value;
                setSelectedLineId(newLineId);
                const picked = allLines.find((l) => l.lineId === newLineId);
                if (['ready', 'paused'].includes(phase)) {
                  toast.info('Switching outbound Caller ID...');
                  const res = await switchLine(newLineId);
                  if (res.success) {
                    toast.success(`Calling as ${picked?.callerId}`);
                  } else {
                    toast.error(res.error || 'Failed to switch line.');
                  }
                } else {
                  toast.info(`Selected Caller ID: ${picked?.callerId}`);
                }
              }}
            >
              {allLines.map((l) => (
                <option key={l.lineId} value={l.lineId}>
                  {l.callerId}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', gap: 6, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--pa-line-1, #f1f5f9)' }}>
              {['offline', 'error'].includes(phase) ? (
                <button
                  type="button"
                  className="call-btn call-btn-green call-btn-sm"
                  style={{ flex: 1, fontSize: 12, padding: '6px 10px' }}
                  onClick={async () => {
                    setDropdownOpen(false);
                    const res = await goOnline(selectedLineId || activeLine?.lineId);
                    if (res?.success) toast.success('You are online and ready to call.');
                    else if (res?.error) toast.error(res.error);
                  }}
                >
                  <Phone size={12} /> Go Online
                </button>
              ) : (
                <button
                  type="button"
                  className="call-btn call-btn-light call-btn-sm"
                  style={{ flex: 1, fontSize: 12, padding: '6px 10px' }}
                  onClick={async () => {
                    setDropdownOpen(false);
                    await setPaused(phase !== 'paused');
                  }}
                >
                  {phase === 'paused' ? 'Resume' : 'Pause'}
                </button>
              )}
              <button
                type="button"
                className="call-btn call-btn-light call-btn-sm"
                style={{ fontSize: 12, padding: '6px 10px' }}
                onClick={() => {
                  setDropdownOpen(false);
                  openPanel();
                }}
                title="Open Dialpad Softphone"
              >
                Dialpad
              </button>
            </div>
          </div>
        )}
      </div>

      <Softphone connectedLines={allLines} />
    </div>
  );
}
