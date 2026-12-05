/**
 * frontend/src/features/calling/components/ConnectPhoneLine.jsx
 *
 * My Profile -> "Phone line". Each team member who makes calls signs in once
 * with their own TCN agent login; TCN then sends them back here.
 */

import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Phone, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import { useCallingStore } from '../store/useCallingStore';
import '../calling.css';

const box = { background: 'var(--pa-surface-1, #fff)', border: '1px solid var(--pa-line-2, #e2e8f0)', borderRadius: 14, padding: 22, display: 'grid', gap: 14 };

function ExtensionField({ line }) {
  const setExtension = useCallingStore((s) => s.setExtension);
  const [value, setValue] = useState(line.extension || '');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setValue(line.extension || ''); }, [line.extension]);
  const save = async () => {
    setSaving(true);
    const result = await setExtension(line.lineId, value.trim());
    setSaving(false);
    if (result.success) toast.success('Extension saved.'); else toast.error(result.error);
  };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <label className="call-field" style={{ flex: '1 1 180px' }}>
        Your TCN extension <span style={{ fontWeight: 500, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span>
        <input className="call-input" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} maxLength={10} placeholder="e.g. 1042" />
        <small>Lets customers who call back reach you directly.</small>
      </label>
      <button type="button" className="call-btn call-btn-light call-btn-sm" disabled={saving || value === (line.extension || '')} onClick={save}>Save</button>
    </div>
  );
}

export default function ConnectPhoneLine() {
  const { status, fetchStatus, connectLine, disconnectLine, connectingLineId } = useCallingStore();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => { fetchStatus({ force: true }); }, [fetchStatus]);

  // Result of the TCN sign-in round trip (?calling=connected|error&message=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get('calling');
    if (!result) return;
    if (result === 'connected') toast.success('Your phone line is connected. Use the phone button at the top to go online.');
    else toast.error(params.get('message') || 'Your phone line could not be connected.');
    navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  if (!status?.enabled || !status.access?.call || !status.lines?.length) return null;

  const run = async (action, lineId) => {
    const result = await action(lineId);
    if (result && !result.success && result.error) toast.error(result.error);
    else if (action === disconnectLine) toast.success('Phone line disconnected.');
  };

  return (
    <section style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Phone size={18} />
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Phone line</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
            Connect your own TCN login once to call leads from the app. Customers see the company number.
          </p>
        </div>
      </div>

      {!status.canConnect && status.message && (
        <div className="call-notice tone-amber"><AlertCircle size={16} /><span>{status.message}</span></div>
      )}

      {status.lines.map((line) => {
        const busy = connectingLineId === line.lineId;
        return (
          <div key={line.lineId} className="call-item">
            <div className="call-row">
              <div>
                <strong>{line.name}</strong>
                <div className="muted" style={{ fontSize: 12 }}>Shows as {line.callerId}</div>
              </div>
              {line.connected && !line.needsReconnect && <span className="call-pill tone-green"><CheckCircle2 size={12} />Connected</span>}
              {line.needsReconnect && <span className="call-pill tone-amber">Sign-in expired</span>}
            </div>
            {line.connected && !line.needsReconnect && <ExtensionField line={line} />}
            <div className="call-actions">
              {(!line.connected || line.needsReconnect) && (
                <button type="button" className="call-btn call-btn-primary call-btn-sm" disabled={busy || !status.canConnect} onClick={() => run(connectLine, line.lineId)}>
                  {busy ? <Loader2 size={14} className="call-spin" /> : <Phone size={14} />} {line.needsReconnect ? 'Reconnect' : 'Connect my TCN login'}
                </button>
              )}
              {line.connected && (
                <button type="button" className="call-btn call-btn-light call-btn-sm" disabled={busy} onClick={() => run(disconnectLine, line.lineId)}>
                  Disconnect
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
