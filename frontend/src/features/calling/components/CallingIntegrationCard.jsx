/**
 * frontend/src/features/calling/components/CallingIntegrationCard.jsx
 *
 * Calling card on Settings -> Integrations (Client Admin). The Super Admin sets
 * up the company's TCN account; here the company turns Calling on/off and sees
 * which team members have connected their own phone login.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, CheckCircle2, Loader2, Users } from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useCallingStore } from '../store/useCallingStore';
import '../calling.css';

const SETUP_STATUS = {
  not_enabled: { label: 'Not included', tone: 'gray' },
  not_set_up: { label: 'Not set up', tone: 'gray' },
  draft: { label: 'Setup incomplete', tone: 'amber' },
  ready: { label: 'Ready to turn on', tone: 'blue' },
  active: { label: 'On', tone: 'green' },
  suspended: { label: 'Paused', tone: 'amber' },
};

export function SetupStatusPill({ status }) {
  const meta = SETUP_STATUS[status] || SETUP_STATUS.not_set_up;
  return <span className={`call-pill tone-${meta.tone}`}>{meta.label}</span>;
}

export default function CallingIntegrationCard() {
  const { status, fetchStatus, setActive, isUpdatingStatus, team, fetchTeam } = useCallingStore();
  const [confirmOff, setConfirmOff] = useState(false);
  const [showTeam, setShowTeam] = useState(false);

  useEffect(() => { fetchStatus({ force: true }); }, [fetchStatus]);
  useEffect(() => { if (showTeam) fetchTeam(); }, [showTeam, fetchTeam]);

  if (!status?.enabled) return null;
  const isOn = status.status === 'active';

  const toggle = async (active) => {
    const result = await setActive(active);
    setConfirmOff(false);
    if (result.success) toast.success(active ? 'Calling is now on for your company.' : 'Calling has been turned off.');
    else toast.error(result.error);
  };

  return (
    <article className="card" style={{ padding: 20, display: 'grid', gap: 13, alignContent: 'start' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Phone size={22} />
        <h2 style={{ margin: 0, fontSize: 18 }}>Calling</h2>
      </div>

      <div style={{ color: isOn ? '#087443' : '#64748b', fontSize: 13 }}>
        {isOn ? <><CheckCircle2 size={15} style={{ verticalAlign: '-3px', marginRight: 5 }} />On</>
          : status.canActivate ? 'Ready' : status.status === 'suspended' ? 'Paused' : 'Waiting for setup'}
        {status.lines?.length ? ` · ${status.lines.length} ${status.lines.length === 1 ? 'line' : 'lines'}` : ''}
      </div>

      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {isOn
          ? 'Team members with call access connect their own phone login from My Profile, then call leads from the app.'
          : status.canActivate
            ? 'Your phone account is ready. Turn it on to let your team call leads from the app.'
            : status.message}
      </p>

      {(isOn || status.canActivate) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!isOn && (
            <button type="button" className="primary" disabled={isUpdatingStatus} onClick={() => toggle(true)}>
              {isUpdatingStatus ? <Loader2 size={14} className="call-spin" /> : null} Turn on Calling
            </button>
          )}
          <Link to="/module/profile" className="ghost" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            <Phone size={13} style={{ marginRight: 4 }} />Connect my phone line
          </Link>
          <button type="button" className="ghost" onClick={() => setShowTeam((v) => !v)}>
            <Users size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />{showTeam ? 'Hide team' : 'Who is connected'}
          </button>
          {isOn && <button type="button" className="ghost" disabled={isUpdatingStatus} onClick={() => setConfirmOff(true)}>Turn off</button>}
        </div>
      )}

      {showTeam && (
        team.length === 0
          ? <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Nobody has connected a phone line yet.</p>
          : <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: 'grid', gap: 4 }}>
            {team.map((m) => <li key={`${m.userId}-${m.lineId}`}>{m.name} · {m.lineName}{m.needsReconnect ? ' · needs to reconnect' : ''}</li>)}
          </ul>
      )}

      <ConfirmDialog open={confirmOff} title="Turn off Calling?" confirmLabel="Turn off" loading={isUpdatingStatus}
        onConfirm={() => toggle(false)} onCancel={() => setConfirmOff(false)}>
        Your team will not be able to make calls until Calling is turned on again. Past calls stay in Activities → Calls.
      </ConfirmDialog>
    </article>
  );
}
