/**
 * frontend/src/features/calling/components/CallTimeline.jsx
 *
 * Step-by-step story of one phone call for the call details popup: when it
 * was dialled, answered, put on hold, transferred and ended, plus ring / talk /
 * hold time and the phone service's own result.
 */

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { callEventLabel, callStatusLabel, ENDED_BY_LABEL, formatSeconds } from '../callStatus';
import '../calling.css';

const time = (value) => (value
  ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  : '');

const SOURCE_LABEL = { tcn: 'Phone service', system: 'System' };
const TRANSFER_STATUS = { started: 'started', completed: 'completed', cancelled: 'cancelled', failed: 'failed', ended: 'ended' };

/** One line of detail under a step, in plain words. */
function eventDetail(event) {
  const d = event.detail || {};
  switch (event.event_type) {
    case 'dialing': return d.callerId ? `Calling from ${d.callerId}` : '';
    case 'resumed': return d.holdSeconds ? `On hold ${formatSeconds(d.holdSeconds)} in total` : '';
    case 'ended': return [
      d.status && callStatusLabel(d.status),
      d.reason,
      d.endedBy && `Ended by ${(ENDED_BY_LABEL[d.endedBy] || d.endedBy).toLowerCase()}`,
      d.sipCode && `Network code ${d.sipCode}`,
    ].filter(Boolean).join(' · ');
    case 'provider_result': return [d.result, d.talkSeconds && `Talk time ${formatSeconds(d.talkSeconds)}`].filter(Boolean).join(' · ');
    case 'closed_by_system': return d.reason || '';
    case 'transfer_started': return d.targetLabel ? `Transfer initiated to ${d.targetLabel}` : '';
    case 'transfer_completed': return d.targetLabel ? `Handed off to ${d.targetLabel}` : '';
    case 'transfer_cancelled': return d.targetLabel ? `Cancelled transfer to ${d.targetLabel}` : '';
    case 'conference_started': return d.targetLabel ? `Joined into conference with ${d.targetLabel}` : '';
    case 'conference_completed': return d.targetLabel ? `3-Way conference handed off to ${d.targetLabel}` : '';
    default: return '';
  }
}

/** @param {{ callId: string, loadTimeline: (callId: string) => Promise<{ call, events, transfers }> }} props */
export default function CallTimeline({ callId, loadTimeline }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    loadTimeline(callId)
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setError('Could not load what happened on this call.'); });
    return () => { cancelled = true; };
  }, [callId, loadTimeline]);

  if (error) return <p className="call-timeline-empty">{error}</p>;
  if (!data) {
    return (
      <div className="call-timeline-empty">
        <Loader2 size={14} className="call-spin" /> Loading call history…
      </div>
    );
  }

  const { call, events, transfers } = data;
  const steps = [
    ...events.map((event) => ({
      at: event.occurred_at,
      label: callEventLabel(event.event_type),
      detail: eventDetail(event),
      source: SOURCE_LABEL[event.source],
      tone: event.event_type === 'ended' || event.event_type === 'closed_by_system' ? 'end' : 'step',
    })),
    ...transfers.map((t) => ({
      at: t.created_at,
      label: `Transfer to ${t.target_label}`,
      detail: [TRANSFER_STATUS[t.status] || t.status, t.conferenced_at && 'joined as a conference call', t.error]
        .filter(Boolean).join(' · '),
      tone: 'step',
    })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));

  return (
    <div className="call-timeline">
      <div className="call-timeline-stats">
        <div><span>Ringing</span><b>{formatSeconds(call.ring_seconds)}</b></div>
        <div><span>Talk time</span><b>{formatSeconds(call.talk_seconds)}</b></div>
        <div><span>On hold</span><b>{formatSeconds(call.hold_seconds)}</b></div>
        <div><span>Phone service result</span><b>{call.provider_status || 'Not received yet'}</b></div>
      </div>

      <div className="call-timeline-title">What happened</div>
      {steps.length === 0 ? (
        <p className="call-timeline-empty">No step-by-step history for this call (made before it was recorded).</p>
      ) : (
        <ol className="call-timeline-list">
          {steps.map((step, index) => (
            <li key={`${step.at}-${index}`} className={`call-timeline-step ${step.tone}`}>
              <span className="call-timeline-time">{time(step.at)}</span>
              <div>
                <div className="call-timeline-label">
                  {step.label}
                  {step.source && <span className="call-timeline-source">{step.source}</span>}
                </div>
                {step.detail && <div className="call-timeline-detail">{step.detail}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
