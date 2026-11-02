/**
 * frontend/src/features/calling/components/Softphone.jsx
 *
 * Floating softphone (bottom-right), opened from the round phone button or the
 * header status. One panel for everything:
 *   offline  -> choose line, Go online
 *   ready    -> number display, dial pad, Call; Pause / Log out
 *   incoming -> Answer / Decline
 *   on call  -> Mute, Hold, Keypad, Transfer, End
 *   after    -> "How did the call go?"
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft, Delete, Grid3x3, Loader2, LogOut, Mic, MicOff, Minus, Pause, Phone, PhoneIncoming, PhoneOff, Play, Users,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useSoftphoneStore } from '../store/useSoftphoneStore';
import '../calling.css';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const OUTCOMES = ['Interested', 'Call Back', 'Not Interested', 'No Answer'];
export const PHASE_LABEL = {
  offline: 'Not ready',
  connecting: 'Connecting…',
  ready: 'Ready',
  paused: 'Paused',
  dialing: 'Calling…',
  ringing_in: 'Incoming call',
  on_call: 'On a call',
  wrap_up: 'Finishing call',
  error: 'Not connected',
};
export const phaseTone = (phase) => ({
  ready: 'ready', paused: 'paused', error: 'error',
  dialing: 'busy', on_call: 'busy', ringing_in: 'busy', wrap_up: 'busy',
}[phase] || '');

const notify = (result) => { if (result && !result.success && result.error) toast.error(result.error); };
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const formatTimer = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

function Keypad({ onKey }) {
  return <div className="softphone-keypad">{KEYS.map((key) => <button key={key} type="button" onClick={() => onKey(key)}>{key}</button>)}</div>;
}

function TransferView() {
  const { transfer, transferTargets, busy, loadTransferTargets, startTransfer, completeTransfer, cancelTransfer, startConference, toggleMemberMute, refreshTransferMembers } = useSoftphoneStore();
  const [tab, setTab] = useState('agent');
  const [number, setNumber] = useState('');

  useEffect(() => { if (!transfer) loadTransferTargets(); }, [transfer, loadTransferTargets]);
  useEffect(() => {
    if (!transfer) return undefined;
    const timer = setInterval(refreshTransferMembers, 4000);
    return () => clearInterval(timer);
  }, [transfer, refreshTransferMembers]);

  if (transfer) {
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        <p className="softphone-note">{transfer.conferenced ? 'Everyone is on the call together.' : <>Talking to <b>{transfer.label}</b>. The caller is on hold.</>}</p>
        {transfer.members?.length > 0 && (
          <div className="softphone-list">
            {transfer.members.map((m) => (
              <div key={m.id} className="softphone-member">
                <span>{m.label}{m.isAgent ? ' (team)' : ''}</span>
                <button type="button" className="call-btn call-btn-light call-btn-sm" onClick={async () => notify(await toggleMemberMute(m))}>
                  {m.muted ? <><MicOff size={13} /> Unmute</> : <><Mic size={13} /> Mute</>}
                </button>
              </div>
            ))}
          </div>
        )}
        <button type="button" className="softphone-call green" disabled={busy === 'transfer'} onClick={async () => notify(await completeTransfer())}>
          <ArrowRightLeft size={16} /> Complete transfer
        </button>
        <div className="softphone-two">
          {!transfer.conferenced && (
            <button type="button" className="call-btn call-btn-light" disabled={busy === 'transfer'} onClick={async () => notify(await startConference())}>
              <Users size={14} /> Conference
            </button>
          )}
          <button type="button" className="call-btn call-btn-light" disabled={busy === 'transfer'} onClick={async () => notify(await cancelTransfer())}>
            Back to caller
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="softphone-tabs">
        <button type="button" className={tab === 'agent' ? 'active' : ''} onClick={() => setTab('agent')}>Colleague</button>
        <button type="button" className={tab === 'number' ? 'active' : ''} onClick={() => setTab('number')}>Phone number</button>
      </div>
      {tab === 'agent' ? (
        transferTargets.length === 0
          ? <p className="softphone-note">No colleagues have connected a phone line yet.</p>
          : <div className="softphone-list">
            {transferTargets.map((t) => (
              <button key={t.userId} type="button" disabled={busy === 'transfer'}
                onClick={async () => notify(await startTransfer({ type: 'agent', targetUserId: t.userId }))}>
                <span>{t.name}</span><ArrowRightLeft size={14} />
              </button>
            ))}
          </div>
      ) : (
        <form style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => { e.preventDefault(); notify(await startTransfer({ type: 'number', phone: number })); }}>
          <input className="call-input" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 98765 43210" inputMode="tel" />
          <button type="submit" className="softphone-call" disabled={!number.trim() || busy === 'transfer'}>
            {busy === 'transfer' ? <Loader2 size={16} className="call-spin" /> : <ArrowRightLeft size={16} />} Transfer
          </button>
        </form>
      )}
    </div>
  );
}

function OnCallView() {
  const { phase, call, muted, busy, transfer, hangUp, toggleHold, toggleMute, pressKey } = useSoftphoneStore();
  const [panel, setPanel] = useState(null); // 'keypad' | 'transfer'
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { if (transfer) setPanel('transfer'); }, [transfer]);

  const connected = phase === 'on_call' && Boolean(call.answeredAt);
  return (
    <>
      <div className="softphone-party">
        <div className="avatar">{initials(call.leadName || call.phone)}</div>
        <h4>{call.leadName || 'Unknown caller'}</h4>
        <small>{call.phone || 'Finding the number…'}</small>
      </div>
      <div className="softphone-timer">
        {phase === 'dialing' ? 'Calling…' : !call.answeredAt ? 'Ringing…' : call.onHold && !transfer ? 'On hold' : formatTimer(now - call.answeredAt)}
      </div>
      <div className="softphone-controls">
        <button type="button" className={muted ? 'on' : ''} disabled={!connected} onClick={toggleMute}>
          {muted ? <MicOff size={17} /> : <Mic size={17} />}{muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" className={call.onHold ? 'on' : ''} disabled={!connected || busy === 'hold' || Boolean(transfer)}
          onClick={async () => notify(await toggleHold())}>
          {call.onHold ? <Play size={17} /> : <Pause size={17} />}{call.onHold ? 'Resume' : 'Hold'}
        </button>
        <button type="button" className={panel === 'keypad' ? 'on' : ''} disabled={!connected} onClick={() => setPanel(panel === 'keypad' ? null : 'keypad')}>
          <Grid3x3 size={17} />Keypad
        </button>
        <button type="button" className={panel === 'transfer' ? 'on' : ''} disabled={!connected} onClick={() => setPanel(panel === 'transfer' ? null : 'transfer')}>
          <ArrowRightLeft size={17} />Transfer
        </button>
      </div>
      {panel === 'keypad' && <Keypad onKey={async (key) => notify(await pressKey(key))} />}
      {panel === 'transfer' && <TransferView />}
      <button type="button" className="softphone-call red" disabled={phase === 'dialing'} onClick={async () => notify(await hangUp())}>
        <PhoneOff size={16} /> End call
      </button>
    </>
  );
}

export default function Softphone({ connectedLines }) {
  const {
    phase, line, error, busy, incoming, call, lastCall, panelOpen, dialNumber,
    togglePanel, closePanel, setDialNumber, pressKey, backspace, placeCall,
    goOnline, goOffline, setPaused, clearError, acceptIncoming, declineIncoming, saveOutcome, dismissOutcome,
  } = useSoftphoneStore();
  const [lineId, setLineId] = useState('');

  useEffect(() => {
    if (!lineId && connectedLines.length) setLineId((connectedLines.find((l) => l.isDefault) || connectedLines[0]).lineId);
  }, [connectedLines, lineId]);

  const online = ['ready', 'paused'].includes(phase);
  const fabClass = phase === 'ringing_in' ? 'ringing' : phaseTone(phase) === 'busy' ? 'busy' : phase === 'ready' ? 'ready' : '';

  let body;
  if (['offline', 'error'].includes(phase)) {
    body = (
      <>
        {error && <div className="call-notice tone-red" style={{ fontSize: 12.5 }}>{error}</div>}
        {connectedLines.length > 1 && (
          <select className="call-select" value={lineId} onChange={(e) => setLineId(e.target.value)} aria-label="Phone line">
            {connectedLines.map((l) => <option key={l.lineId} value={l.lineId}>{l.name} ({l.callerId})</option>)}
          </select>
        )}
        <p className="softphone-note">Go online to call leads and receive calls. Your browser will ask to use the microphone.</p>
        <button type="button" className="softphone-call green" onClick={async () => {
          clearError();
          const result = await goOnline(lineId);
          if (result.success) toast.success('You are online and ready to call.'); else notify(result);
        }}><Phone size={16} /> Go online</button>
      </>
    );
  } else if (phase === 'connecting') {
    body = <p className="softphone-note"><Loader2 size={16} className="call-spin" style={{ verticalAlign: '-3px' }} /> Connecting to the phone service…</p>;
  } else if (phase === 'ringing_in' && incoming) {
    body = (
      <>
        <div className="softphone-party">
          <div className="avatar"><PhoneIncoming size={22} /></div>
          <h4>{incoming.leadName || 'Incoming call'}</h4>
          <small>{incoming.phone || 'Finding the number…'}</small>
        </div>
        <div className="softphone-two">
          <button type="button" className="softphone-call green" disabled={busy === 'accept'} onClick={async () => notify(await acceptIncoming())}>
            {busy === 'accept' ? <Loader2 size={16} className="call-spin" /> : <Phone size={16} />} Answer
          </button>
          <button type="button" className="softphone-call red" onClick={async () => notify(await declineIncoming())}><PhoneOff size={16} /> Decline</button>
        </div>
      </>
    );
  } else if (call && ['dialing', 'on_call'].includes(phase)) {
    body = <OnCallView />;
  } else if (lastCall) {
    body = (
      <>
        <p className="softphone-note">Call ended. How did the call with <b>{lastCall.leadName || 'the lead'}</b> go?</p>
        <div className="softphone-outcomes">
          {OUTCOMES.map((outcome) => (
            <button key={outcome} type="button" onClick={async () => {
              const result = await saveOutcome(outcome);
              if (result.success) toast.success('Saved to Activities → Calls.'); else notify(result);
            }}>{outcome}</button>
          ))}
        </div>
        <button type="button" className="call-btn call-btn-light call-btn-sm" onClick={dismissOutcome}>Skip</button>
      </>
    );
  } else {
    body = (
      <>
        <input className="softphone-number" value={dialNumber} onChange={(e) => setDialNumber(e.target.value)}
          placeholder="Enter number" inputMode="tel" aria-label="Number to call"
          onKeyDown={async (e) => { if (e.key === 'Enter' && phase === 'ready') notify(await placeCall()); }} />
        <Keypad onKey={pressKey} />
        <button type="button" className="softphone-backspace" onClick={backspace} aria-label="Delete last digit"><Delete size={17} /></button>
        <button type="button" className="softphone-call" disabled={phase !== 'ready' || !dialNumber} onClick={async () => notify(await placeCall())}>
          <Phone size={16} /> Call
        </button>
        {phase === 'wrap_up' && <p className="softphone-note">Getting ready for the next call…</p>}
        {phase === 'paused' && <p className="softphone-note">You are paused. Resume to make or receive calls.</p>}
      </>
    );
  }

  return (
    <>
      {panelOpen && (
        <section className="softphone" role="dialog" aria-label="Softphone">
          <header className="softphone-head">
            <span className="icon"><Phone size={16} /></span>
            <b>Softphone</b>
            <button type="button" onClick={closePanel} aria-label="Minimise"><Minus size={15} /></button>
          </header>
          <div className="softphone-status">
            <span className={`dot ${phaseTone(phase)}`} />
            <span>{PHASE_LABEL[phase]}</span>
            {line && <span className="line">{line.name}</span>}
          </div>
          <div className="softphone-body">{body}</div>
          {online && !call && !incoming && (
            <div className="softphone-foot">
              <button type="button" disabled={busy === 'availability'} onClick={async () => notify(await setPaused(phase !== 'paused'))}>
                {phase === 'paused' ? <><Play size={16} />Resume</> : <><Pause size={16} />Pause</>}
              </button>
              <button type="button" onClick={async () => notify(await goOffline())}><LogOut size={16} />Log out</button>
            </div>
          )}
        </section>
      )}
      <button type="button" className={`softphone-fab ${fabClass}`} onClick={togglePanel} aria-label={panelOpen ? 'Hide softphone' : 'Show softphone'}>
        {phase === 'ringing_in' ? <PhoneIncoming size={22} /> : <Phone size={22} />}
      </button>
    </>
  );
}
