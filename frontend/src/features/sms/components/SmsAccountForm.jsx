/**
 * frontend/src/features/sms/components/SmsAccountForm.jsx
 *
 * Super Admin: the company's SMS account. Provider fields are drawn from the
 * provider description sent by the server, so new providers need no UI change.
 * Saving always checks the details with the provider.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldCheck, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useSmsSetupStore } from '../store/useSmsSetupStore';

const emptyForm = (config, providers, entitledKey) => ({
  providerKey: entitledKey || config?.providerKey || providers[0]?.key || '',
  credentials: { ...(config?.publicCredentials || {}) },
  senderId: config?.senderId || '',
  dltEntityId: config?.dltEntityId || '',
  defaultCountryCode: config?.defaultCountryCode || '91',
});

export default function SmsAccountForm() {
  const { options, setup, isSaving, saveConfig, recheck, removeConfig } = useSmsSetupStore();
  const config = setup?.config;
  const entitledKey = setup?.entitledProviderKey || config?.providerKey;
  const [form, setForm] = useState(() => emptyForm(config, options.providers, entitledKey));
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => { setForm(emptyForm(config, options.providers, entitledKey)); }, [setup?.tenant?.tenantId, config?.updatedAt, entitledKey, options.providers]);

  const provider = useMemo(() => options.providers.find((p) => p.key === form.providerKey), [options.providers, form.providerKey]);
  // Saved secrets are never sent back; a blank field keeps the saved value.
  const keepsSavedKey = Boolean(config?.hasCredentials && config.providerKey === form.providerKey);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updateCredential = (key, value) => setForm((current) => ({ ...current, credentials: { ...current.credentials, [key]: value } }));

  const submit = async (event) => {
    event.preventDefault();
    const result = await saveConfig({
      providerKey: form.providerKey,
      credentials: form.credentials,
      senderId: form.senderId.trim(),
      dltEntityId: form.dltEntityId.trim() || null,
      defaultCountryCode: form.defaultCountryCode.trim(),
    });
    if (!result.success) return toast.error(result.error);
    if (result.check.ok) toast.success('Saved. The account details work.');
    else toast.warn(`Saved, but the check failed: ${result.check.message}`);
    setForm((current) => ({ ...current, credentials: { ...(config?.publicCredentials || current.credentials) } }));
    return undefined;
  };

  const runCheck = async () => {
    const result = await recheck();
    if (!result.success) toast.error(result.error);
    else if (result.check.ok) toast.success('The account details work.');
    else toast.warn(result.check.message);
  };

  const remove = async () => {
    const result = await removeConfig();
    setConfirmRemove(false);
    if (result.success) toast.success('SMS account removed for this company.');
    else toast.error(result.error);
  };

  return (
    <form className="sms-section" onSubmit={submit}>
      <div className="sms-form-grid">
        <label className="sms-field full">
          SMS service
          <select
            className="sms-select"
            value={form.providerKey}
            onChange={(e) => update('providerKey', e.target.value)}
            disabled={Boolean(setup?.entitledProviderKey)}
            required
          >
            {options.providers.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} {setup?.entitledProviderKey === p.key ? '(Assigned in Module Assignment)' : ''}
              </option>
            ))}
          </select>
          {setup?.entitledProviderKey && (
            <small style={{ color: 'var(--pa-accent-fg, #0284c7)', marginTop: 4, display: 'block', fontWeight: 500 }}>
              Active module assigned to this company: <b>{setup?.entitledProviderName || form.providerKey}</b>
            </small>
          )}
        </label>

        {(provider?.fields || []).map((field) => (
          <label className="sms-field full" key={field.name}>
            {field.label}
            <input
              className="sms-input"
              type={field.type === 'secret' ? 'password' : 'text'}
              autoComplete={field.type === 'secret' ? 'new-password' : 'off'}
              value={form.credentials[field.name] || ''}
              onChange={(e) => updateCredential(field.name, e.target.value)}
              placeholder={field.type === 'secret' && keepsSavedKey ? 'Saved securely — enter only to replace' : `Enter ${field.label.toLowerCase()}`}
              required={field.required && !(field.type === 'secret' && keepsSavedKey)}
            />
            {field.help && <small>{field.help}</small>}
          </label>
        ))}

        <label className="sms-field">
          Sender name
          <input className="sms-input" value={form.senderId} onChange={(e) => update('senderId', e.target.value.toUpperCase())} maxLength={11} placeholder="e.g. BRIGHT" required />
          <small>The approved name people see on their phone (3–11 letters or numbers).</small>
        </label>

        <label className="sms-field">
          Default country code
          <input className="sms-input" value={form.defaultCountryCode} onChange={(e) => update('defaultCountryCode', e.target.value.replace(/\D/g, ''))} maxLength={4} placeholder="91" required />
          <small>Added to numbers saved without one. Use 91 for India.</small>
        </label>

        <label className="sms-field full">
          DLT entity ID <span style={{ fontWeight: 500, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span>
          <input className="sms-input" value={form.dltEntityId} onChange={(e) => update('dltEntityId', e.target.value)} maxLength={40} placeholder="e.g. 1201159xxxxxxxxxxxx" />
          <small>The company's business registration ID for sending SMS in India.</small>
        </label>
      </div>

      <div className="sms-actions">
        <button type="submit" className="sms-btn sms-btn-primary" disabled={isSaving}>
          {isSaving ? <Loader2 size={15} className="sms-spin" /> : <ShieldCheck size={15} />} Save and check
        </button>
        {config && (
          <>
            <button type="button" className="sms-btn sms-btn-light" disabled={isSaving} onClick={runCheck}><RefreshCw size={14} /> Check again</button>
            <button type="button" className="sms-btn sms-btn-danger" disabled={isSaving} onClick={() => setConfirmRemove(true)} style={{ marginLeft: 'auto' }}><Trash2 size={14} /> Remove</button>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmRemove}
        tone="danger"
        title="Remove the SMS account?"
        confirmLabel="Remove"
        loading={isSaving}
        onConfirm={remove}
        onCancel={() => setConfirmRemove(false)}
      >
        This company will stop sending SMS immediately. Templates and past messages are kept.
      </ConfirmDialog>
    </form>
  );
}
