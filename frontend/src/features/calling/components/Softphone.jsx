/**
 * frontend/src/features/calling/components/Softphone.jsx
 *
 * Floating softphone (bottom-right), opened from the round phone button,
 * header status, or by clicking Call on any lead.
 * Matches the reference design with status, prefilled phone number,
 * keypad, Call button, and Pause/Logout action bar.
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Delete,
  Grid3x3,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  Minus,
  Pause,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Play,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useSoftphoneStore } from '../store/useSoftphoneStore';
import { callStatusLabel, callStatusTone } from '../callStatus';
import '../calling.css';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const OUTCOMES = ['Interested', 'Call Back', 'Not Interested', 'No Answer'];

export const PHASE_LABEL = {
  offline: 'Not ready',
  connecting: 'Connecting...',
  ready: 'Ready',
  paused: 'Paused',
  dialing: 'Calling...',
  ringing_in: 'Incoming call',
  on_call: 'On a call',
  wrap_up: 'Finishing call',
  error: 'Not connected',
};

export const phaseTone = (phase) =>
  ({
    ready: 'ready',
    paused: 'paused',
    error: 'error',
    dialing: 'busy',
    on_call: 'busy',
    ringing_in: 'busy',
    wrap_up: 'busy',
  }[phase] || '');

const notify = (result) => {
  if (result && !result.success && result.error) toast.error(result.error);
};

const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';

const formatTimer = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

function Keypad({ onKey }) {
  return (
    <div className="softphone-keypad">
      {KEYS.map((key) => (
        <button key={key} type="button" onClick={() => onKey(key)}>
          {key}
        </button>
      ))}
    </div>
  );
}

function TransferView() {
  const {
    call,
    transfer,
    transferTargets,
    busy,
    loadTransferTargets,
    startTransfer,
    completeTransfer,
    cancelTransfer,
    startConference,
    toggleMemberMute,
    refreshTransferMembers,
  } = useSoftphoneStore();
  const [tab, setTab] = useState('number');
  const [number, setNumber] = useState('');
  const [agentSearch, setAgentSearch] = useState('');

  useEffect(() => {
    if (!transfer) loadTransferTargets();
  }, [transfer, loadTransferTargets]);

  useEffect(() => {
    if (!transfer) return undefined;
    const timer = setInterval(refreshTransferMembers, 4000);
    return () => clearInterval(timer);
  }, [transfer, refreshTransferMembers]);

  if (transfer) {
    const rawMembers = transfer.members || [];
    let seenCaller = false;
    let seenTarget = false;
    let seenAgent = false;

    const participants = rawMembers.length > 0 ? rawMembers.map((m, index) => {
      let isCaller = false;
      let isTarget = false;
      let isAgent = false;

      if (m.role === 'agent' || m.isAgent) {
        isAgent = true;
        seenAgent = true;
      } else if (m.role === 'caller' && !seenCaller) {
        isCaller = true;
        seenCaller = true;
      } else if (m.role === 'target' && !seenTarget) {
        isTarget = true;
        seenTarget = true;
      } else if (!seenCaller) {
        isCaller = true;
        seenCaller = true;
      } else if (!seenTarget) {
        isTarget = true;
        seenTarget = true;
      } else {
        isAgent = true;
        seenAgent = true;
      }

      let displayName = m.label;
      let roleLabel = 'Participant';

      if (isCaller) {
        displayName = call?.leadName || 'Customer';
        roleLabel = `Customer (${call?.phone || m.phone || 'Caller'})`;
      } else if (isTarget) {
        displayName = transfer.label || (transfer.targetType === 'agent' ? 'Colleague' : 'External Phone');
        roleLabel = transfer.targetType === 'agent' ? 'Colleague' : 'Consulted Number';
      } else {
        displayName = 'You (Agent)';
        roleLabel = 'Conference Host';
      }

      return {
        ...m,
        displayName,
        roleLabel,
        isCaller,
        isAgent,
        isTarget,
        muted: Boolean(m.muted),
      };
    }) : [
      {
        id: 'customer',
        displayName: call?.leadName || 'Customer',
        roleLabel: `Customer (${call?.phone || 'Caller'})`,
        muted: !transfer.conferenced,
        isCaller: true,
        isTarget: false,
        isAgent: false,
      },
      {
        id: 'target',
        displayName: transfer.label || 'Target Party',
        roleLabel: transfer.targetType === 'agent' ? 'Colleague' : 'Consulted Number',
        muted: false,
        isCaller: false,
        isTarget: true,
        isAgent: false,
      },
    ];

    return (
      <div className="transfer-container">
        <div className={`transfer-status-banner ${transfer.conferenced ? 'conference' : 'consult'}`}>
          {transfer.conferenced ? (
            <>
              <Users size={16} />
              <div>
                <strong>3-Way Conference Call</strong>
                <small>All 3 parties are connected together</small>
              </div>
            </>
          ) : (
            <>
              <Phone size={16} />
              <div>
                <strong>Private Consultation</strong>
                <small>Speaking with {transfer.label}. Customer is on hold.</small>
              </div>
            </>
          )}
        </div>

        <div className="transfer-members-list">
          {participants.map((p) => (
            <div key={p.id} className="transfer-member-row">
              <div className="member-avatar-chip">
                {p.isCaller ? '👤' : (p.isAgent ? '🎧' : (transfer.targetType === 'agent' ? '💼' : '📞'))}
              </div>
              <div className="member-details">
                <div className="member-title">{p.displayName}</div>
                <div className="member-subtitle">{p.roleLabel}</div>
              </div>
              <div className="member-status">
                {p.isAgent ? (
                  <span className="call-badge call-badge-blue">Host</span>
                ) : p.muted ? (
                  <span className="call-badge call-badge-yellow">⏸ On Hold</span>
                ) : (
                  <span className="call-badge call-badge-green">🔊 Active</span>
                )}
              </div>
              {transfer.conferenced && p.isCaller && (
                <button
                  type="button"
                  className={`call-icon-btn ${p.muted ? 'call-btn-light' : 'call-btn-orange'}`}
                  style={{ width: 28, height: 28, flexShrink: 0 }}
                  onClick={async () => notify(await toggleMemberMute(p))}
                  title={p.muted ? 'Unmute participant' : 'Mute participant'}
                >
                  {p.muted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
              )}
            </div>
          ))}
        </div>

        {!transfer.conferenced ? (
          <div className="transfer-actions-stack">
            <button
              type="button"
              className="softphone-call green"
              disabled={busy === 'transfer'}
              onClick={async () => notify(await startConference())}
            >
              {busy === 'transfer' ? <Loader2 size={16} className="call-spin" /> : <Users size={16} />}
              Merge into 3-Way Conference
            </button>
            <div className="softphone-two">
              <button
                type="button"
                className="call-btn call-btn-primary"
                style={{ background: 'var(--pa-accent, #2563eb)', color: '#fff', border: 0, padding: '8px 4px', fontSize: 11.5, fontWeight: 600, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                disabled={busy === 'transfer'}
                onClick={async () => notify(await completeTransfer())}
                title="Complete hand-off and exit"
              >
                <ArrowRightLeft size={13} style={{ flexShrink: 0 }} /> Hand Off (Exit)
              </button>
              <button
                type="button"
                className="call-btn call-btn-light"
                style={{ padding: '8px 4px', fontSize: 11.5, fontWeight: 600, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                disabled={busy === 'transfer'}
                onClick={async () => notify(await cancelTransfer())}
                title="Cancel consultation and return to customer"
              >
                <PhoneOff size={13} style={{ flexShrink: 0 }} /> Cancel Consult
              </button>
            </div>
          </div>
        ) : (
          <div className="transfer-actions-stack">
            <button
              type="button"
              className="softphone-call green"
              disabled={busy === 'transfer'}
              onClick={async () => notify(await completeTransfer())}
            >
              {busy === 'transfer' ? <Loader2 size={16} className="call-spin" /> : <ArrowRightLeft size={15} />}
              Leave Call (Hand Off)
            </button>
            <button
              type="button"
              className="call-btn call-btn-light"
              style={{ padding: '8px 6px', fontSize: 12, fontWeight: 600, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%' }}
              disabled={busy === 'transfer'}
              onClick={async () => notify(await cancelTransfer())}
            >
              <PhoneOff size={14} /> End Conference & Keep Caller
            </button>
          </div>
        )}
      </div>
    );
  }

  const filteredTargets = (transferTargets || []).filter((t) =>
    !agentSearch || t.name?.toLowerCase().includes(agentSearch.toLowerCase()) || t.email?.toLowerCase().includes(agentSearch.toLowerCase())
  );

  return (
    <div className="transfer-container">
      <div className="softphone-tabs">
        <button
          type="button"
          className={tab === 'number' ? 'active' : ''}
          onClick={() => setTab('number')}
        >
          <Phone size={13} style={{ marginRight: 4, verticalAlign: -1 }} /> Phone Number
        </button>
        <button
          type="button"
          className={tab === 'agent' ? 'active' : ''}
          onClick={() => setTab('agent')}
        >
          <Users size={13} style={{ marginRight: 4, verticalAlign: -1 }} /> Colleagues
        </button>
      </div>

      {tab === 'number' ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="softphone-dial-input-box">
            <input
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="Enter phone number..."
              inputMode="tel"
              autoFocus
            />
            {number && (
              <button
                type="button"
                className="softphone-backspace"
                onClick={() => setNumber((prev) => prev.slice(0, -1))}
                title="Backspace"
              >
                <Delete size={15} />
              </button>
            )}
          </div>

          <Keypad onKey={(digit) => setNumber((prev) => prev + digit)} />

          <button
            type="button"
            className="softphone-call green"
            disabled={!number.trim() || busy === 'transfer'}
            onClick={async () => {
              notify(await startTransfer({ type: 'number', phone: number }));
            }}
          >
            {busy === 'transfer' ? (
              <Loader2 size={16} className="call-spin" />
            ) : (
              <Phone size={15} />
            )}
            Call & Consult
          </button>
          <p className="softphone-note" style={{ fontSize: 11 }}>
            Dials this number privately while keeping customer on hold.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <input
            className="call-input"
            style={{ fontSize: 13, padding: '7px 10px' }}
            value={agentSearch}
            onChange={(e) => setAgentSearch(e.target.value)}
            placeholder="Search colleagues..."
          />
          {filteredTargets.length === 0 ? (
            <p className="softphone-note">No available colleagues found.</p>
          ) : (
            <>
              <div className="softphone-list">
                {filteredTargets.map((t) => (
                  <button
                    key={t.userId}
                    type="button"
                    className="softphone-colleague-item"
                    disabled={busy === 'transfer' || !t.online}
                    onClick={async () =>
                      notify(await startTransfer({ type: 'agent', targetUserId: t.userId }))
                    }
                    style={{ opacity: t.online ? 1 : 0.65, cursor: t.online ? 'pointer' : 'not-allowed' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="softphone-avatar-mini">{initials(t.name)}</span>
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 600, color: 'var(--pa-text-1, #1e293b)' }}>{t.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--pa-text-3, #64748b)' }}>{t.email || 'Agent'}</div>
                      </div>
                    </div>
                    {t.online ? (
                      <div className="call-badge call-badge-green" style={{ fontSize: 10 }}>Online · Call</div>
                    ) : (
                      <div className="call-badge call-badge-gray" style={{ fontSize: 10 }}>Offline</div>
                    )}
                  </button>
                ))}
              </div>
              <p className="softphone-note" style={{ fontSize: 11, marginTop: 4 }}>
                Colleagues must be online in their softphone to receive a transfer. To call their mobile, switch to the <strong>Phone Number</strong> tab.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OnCallView() {
  const { phase, call, muted, busy, transfer, hangUp, toggleHold, toggleMute, pressKey } =
    useSoftphoneStore();
  const [panel, setPanel] = useState(null); // 'keypad' | 'transfer'
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (transfer) setPanel('transfer');
  }, [transfer]);

  const connected = phase === 'on_call' && Boolean(call?.answeredAt);

  return (
    <>
      <div className="softphone-party">
        <div className="avatar">{initials(call?.leadName || call?.phone)}</div>
        <h4>{call?.leadName || 'In Call'}</h4>
        <small>{call?.phone || 'Calling...'}</small>
        {call?.campaignName && <small className="softphone-campaign">Auto dialer · {call.campaignName}</small>}
      </div>
      <div className="softphone-timer">
        {phase === 'dialing'
          ? 'Calling...'
          : !call?.answeredAt
            ? 'Ringing...'
            : call?.onHold && !transfer
              ? 'On hold'
              : formatTimer(now - (call?.answeredAt || now))}
      </div>
      <div className="softphone-controls">
        <button
          type="button"
          className={muted ? 'on' : ''}
          disabled={!connected}
          onClick={toggleMute}
        >
          {muted ? <MicOff size={17} /> : <Mic size={17} />}
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button
          type="button"
          className={call?.onHold ? 'on' : ''}
          disabled={!connected || busy === 'hold' || Boolean(transfer)}
          onClick={async () => notify(await toggleHold())}
        >
          {call?.onHold ? <Play size={17} /> : <Pause size={17} />}
          {call?.onHold ? 'Resume' : 'Hold'}
        </button>
        <button
          type="button"
          className={panel === 'keypad' ? 'on' : ''}
          disabled={!connected}
          onClick={() => setPanel(panel === 'keypad' ? null : 'keypad')}
        >
          <Grid3x3 size={17} />
          Keypad
        </button>
        <button
          type="button"
          className={panel === 'transfer' ? 'on' : ''}
          disabled={!connected}
          onClick={() => setPanel(panel === 'transfer' ? null : 'transfer')}
        >
          <ArrowRightLeft size={17} />
          Transfer
        </button>
      </div>
      {panel === 'keypad' && <Keypad onKey={async (key) => notify(await pressKey(key))} />}
      {panel === 'transfer' && <TransferView />}
      <button
        type="button"
        className="softphone-call red"
        onClick={async () => notify(await hangUp())}
      >
        <PhoneOff size={16} /> End call
      </button>
    </>
  );
}

export default function Softphone({ connectedLines = [] }) {
  const {
    phase,
    line,
    busy,
    incoming,
    call,
    lastCall,
    panelOpen,
    dialNumber,
    selectedLineId,
    setSelectedLineId,
    togglePanel,
    closePanel,
    setDialNumber,
    pressKey,
    backspace,
    placeCall,
    goOnline,
    goOffline,
    setPaused,
    acceptIncoming,
    declineIncoming,
    saveOutcome,
    dismissOutcome,
  } = useSoftphoneStore();

  const activeLineId =
    selectedLineId ||
    (connectedLines.find((l) => l.isDefault) || connectedLines[0])?.lineId ||
    '';

  useEffect(() => {
    if (!selectedLineId && connectedLines.length) {
      setSelectedLineId((connectedLines.find((l) => l.isDefault) || connectedLines[0]).lineId);
    }
  }, [connectedLines, selectedLineId, setSelectedLineId]);

  const fabClass =
    phase === 'ringing_in'
      ? 'ringing'
      : phaseTone(phase) === 'busy'
        ? 'busy'
        : phase === 'ready'
          ? 'ready'
          : '';

  let body;

  if (phase === 'ringing_in' && incoming) {
    // 1. Incoming Call view
    body = (
      <>
        <div className="softphone-party">
          <div className="avatar">
            <PhoneIncoming size={22} />
          </div>
          <h4>{incoming.leadName || 'Incoming call'}</h4>
          <small>{incoming.phone || 'Finding the number…'}</small>
        </div>
        <div className="softphone-two">
          <button
            type="button"
            className="softphone-call green"
            disabled={busy === 'accept'}
            onClick={async () => notify(await acceptIncoming())}
          >
            {busy === 'accept' ? (
              <Loader2 size={16} className="call-spin" />
            ) : (
              <Phone size={16} />
            )}{' '}
            Answer
          </button>
          <button
            type="button"
            className="softphone-call red"
            onClick={async () => notify(await declineIncoming())}
          >
            <PhoneOff size={16} /> Decline
          </button>
        </div>
      </>
    );
  } else if (call && ['dialing', 'on_call'].includes(phase)) {
    // 2. Active Call view
    body = <OnCallView />;
  } else if (lastCall) {
    // 3. Post-call wrap-up
    body = (
      <>
        {lastCall.result && (
          <div className={`softphone-call-result tone-${callStatusTone(lastCall.result.status)}`}>
            <b>{callStatusLabel(lastCall.result.status)}</b>
            {lastCall.result.reason ? <span> · {lastCall.result.reason}</span> : null}
          </div>
        )}
        <p className="softphone-note">
          Call ended. How did the call with <b>{lastCall.leadName || 'the lead'}</b> go?
        </p>
        <div className="softphone-outcomes">
          {OUTCOMES.map((outcome) => (
            <button
              key={outcome}
              type="button"
              onClick={async () => {
                const result = await saveOutcome(outcome);
                if (result.success) toast.success('Saved to Activities → Calls.');
                else notify(result);
              }}
            >
              {outcome}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="call-btn call-btn-light call-btn-sm"
          onClick={dismissOutcome}
        >
          Skip
        </button>
      </>
    );
  } else {
    // 4. Default Dialer View (Matches Reference Screenshot Exactly)
    body = (
      <>
        {/* Large Phone Number Display */}
        <input
          className="softphone-number"
          value={dialNumber}
          onChange={(e) => setDialNumber(e.target.value)}
          placeholder="Enter number"
          inputMode="tel"
          aria-label="Number to call"
          onKeyDown={async (e) => {
            if (e.key === 'Enter') notify(await placeCall());
          }}
        />

        {/* 3x4 Numeric Keypad */}
        <Keypad onKey={pressKey} />

        {/* Backspace Button */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="softphone-backspace"
            onClick={backspace}
            aria-label="Delete last digit"
            title="Backspace"
          >
            <Delete size={16} />
          </button>
        </div>

        {/* Full-width Call Button */}
        <button
          type="button"
          className="softphone-call"
          disabled={!dialNumber || phase === 'dialing'}
          onClick={async () => notify(await placeCall())}
        >
          {phase === 'dialing' ? (
            <>
              <Loader2 size={16} className="call-spin" /> Calling...
            </>
          ) : (
            <>
              <Phone size={16} /> Call
            </>
          )}
        </button>
      </>
    );
  }

  return (
    <>
      {panelOpen && (
        <section className="softphone" role="dialog" aria-label="Softphone">
          {/* Header (Dark #1e293b with Orange Icon & Minimize) */}
          <header className="softphone-head">
            <span className="icon">
              <Phone size={14} />
            </span>
            <b>Softphone</b>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: phase === 'ready' ? '#10b981' : 'var(--pa-fill-3, #94a3b8)',
                display: 'inline-block',
                marginLeft: 2,
              }}
            />
            <button
              type="button"
              onClick={closePanel}
              aria-label="Minimise"
              title="Close Softphone"
            >
              <Minus size={15} />
            </button>
          </header>

          {/* Subheader / Status Line */}
          <div className="softphone-status">
            <span
              className={`dot ${phaseTone(phase)}`}
              style={{
                backgroundColor:
                  phase === 'ready'
                    ? '#10b981'
                    : phase === 'paused'
                      ? '#f59e0b'
                      : phase === 'connecting'
                        ? '#3b82f6'
                        : '#94a3b8',
              }}
            />
            <span style={{ fontWeight: 600 }}>{PHASE_LABEL[phase] || 'Not ready'}</span>
            {line && (
              <span
                className="line"
                style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--pa-text-3, #64748b)' }}
                title={`Caller ID: ${line.callerId}`}
              >
                {line.callerId}
              </span>
            )}
          </div>

          {/* Main Content Area */}
          <div className="softphone-body">{body}</div>

          {/* Footer Actions (Pause & Logout) */}
          {!call && (
            <div className="softphone-foot">
              <button
                type="button"
                disabled={busy === 'availability' || phase === 'connecting' || phase === 'offline'}
                onClick={async () => notify(await setPaused(phase !== 'paused'))}
                title={phase === 'paused' ? 'Resume accepting calls' : 'Pause calls'}
              >
                {phase === 'paused' ? (
                  <>
                    <Play size={14} /> Resume
                  </>
                ) : (
                  <>
                    <Pause size={14} /> Pause
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (phase === 'offline') {
                    closePanel();
                  } else {
                    notify(await goOffline());
                  }
                }}
                title="Log out of phone service"
              >
                <LogOut size={14} /> Logout
              </button>
            </div>
          )}
        </section>
      )}

      {/* Floating Trigger FAB Button at Bottom-Right */}
      <button
        type="button"
        className={`softphone-fab ${fabClass}`}
        onClick={togglePanel}
        aria-label={panelOpen ? 'Hide softphone' : 'Show softphone'}
        title="Open Softphone"
      >
        {phase === 'ringing_in' ? <PhoneIncoming size={22} /> : <Phone size={22} />}
      </button>
    </>
  );
}
