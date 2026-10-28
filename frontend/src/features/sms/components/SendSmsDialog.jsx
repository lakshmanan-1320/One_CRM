/**
 * frontend/src/features/sms/components/SendSmsDialog.jsx
 *
 * Send an SMS from an approved template.
 * - With `leadId`/`lead`: values are pre-filled from the lead; sends to the lead's number.
 * - With `test`: Client Admin enters any number to try a template.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Send, X, AlertCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import { useSmsStore } from '../store/useSmsStore';
import { useAuth } from '../../../hooks/useAuth';
import { smsParts } from './SmsStatus';
import '../sms.css';

const fill = (body, values) =>
  String(body || '').replace(/##\s*([A-Za-z0-9_]+)\s*##/g, (_, key) => values[key] || `[${key}]`);

export default function SendSmsDialog({ open, onClose, leadId = null, lead = null, test = false, onSent }) {
  const { panel } = useAuth();
  const isAdmin = panel === 'client_admin';
  const { templates, isLoadingTemplates, isSending, fetchTemplates, send } = useSmsStore();
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState({});
  const [mobile, setMobile] = useState('');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTemplateId('');
    setValues({});
    setLoadError('');
    setMobile(test ? '' : lead?.phone || '');
    fetchTemplates(test ? undefined : leadId).then((result) => {
      if (result?.error) setLoadError(result.error);
      else if (Array.isArray(result) && result.length === 1) {
        setTemplateId(result[0].templateId);
        setValues(result[0].values || {});
      }
    });
  }, [open, test, leadId, lead?.phone, fetchTemplates]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && !isSending) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSending, onClose]);

  const template = useMemo(() => templates.find((t) => t.templateId === templateId), [templates, templateId]);
  const preview = template ? fill(template.body, values) : '';
  const missing = template ? template.variables.filter((v) => !String(values[v.key] || '').trim()) : [];
  const canSend = template && !missing.length && mobile.trim() && !isSending;

  if (!open) return null;

  const chooseTemplate = (id) => {
    setTemplateId(id);
    setValues(templates.find((t) => t.templateId === id)?.values || {});
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSend) return;
    const payload = test
      ? { mobile: mobile.trim(), templateId, variables: values }
      : { leadId, templateId, variables: values, ...(mobile.trim() !== (lead?.phone || '') ? { mobile: mobile.trim() } : {}) };
    const result = await send(payload, { test });
    if (result.success) {
      toast.success(test ? 'Test message is on its way.' : 'Message is on its way.');
      onSent?.(result.message);
      onClose?.();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="sms-dialog-backdrop" role="presentation" onClick={() => !isSending && onClose?.()}>
      <form className="sms-dialog" role="dialog" aria-modal="true" aria-labelledby="send-sms-title" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <header>
          <div>
            <h2 id="send-sms-title">{test ? 'Send a test message' : 'Send SMS'}</h2>
            <p>{test ? 'Check that messages reach a phone before your team starts using SMS.' : `To ${lead?.name || 'this lead'}`}</p>
          </div>
          <button type="button" className="sms-dialog-close" onClick={onClose} disabled={isSending} aria-label="Close"><X size={16} /></button>
        </header>

        <div className="sms-dialog-body">
          <label className="sms-field">
            Mobile number
            <input className="sms-input" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="e.g. 98765 43210" required />
            {!test && !lead?.phone && <small>This lead has no phone number saved. Enter one to send.</small>}
          </label>

          {isLoadingTemplates ? (
            <div className="sms-empty" style={{ padding: 20 }}><Loader2 className="sms-spin" size={20} /><span>Loading messages…</span></div>
          ) : loadError ? (
            <div className="sms-notice tone-red"><AlertCircle size={16} /><span>{loadError}</span></div>
          ) : templates.length === 0 ? (
            <div className="sms-notice tone-amber" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>No message templates are available yet.</span>
              </div>
              {isAdmin ? (
                <div style={{ alignSelf: 'flex-start' }}>
                  <Link
                    to="/module/sms?tab=templates"
                    className="sms-btn sms-btn-primary sms-btn-sm"
                    onClick={onClose}
                    style={{ textDecoration: 'none' }}
                  >
                    Add message template
                  </Link>
                </div>
              ) : (
                <small className="muted">Please ask your workspace admin to add a message template.</small>
              )}
            </div>
          ) : (
            <>
              <label className="sms-field">
                Message
                <select className="sms-select" value={templateId} onChange={(e) => chooseTemplate(e.target.value)} required>
                  <option value="">Choose a message…</option>
                  {templates.map((t) => <option key={t.templateId} value={t.templateId}>{t.name}</option>)}
                </select>
              </label>

              {template?.variables.map((variable) => (
                <label className="sms-field" key={variable.key}>
                  {variable.label}
                  <input
                    className="sms-input"
                    value={values[variable.key] || ''}
                    onChange={(e) => setValues((current) => ({ ...current, [variable.key]: e.target.value }))}
                    maxLength={500}
                    required
                  />
                </label>
              ))}

              {template && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <span className="sms-field" style={{ display: 'block' }}>Preview</span>
                  <div className="sms-preview">{preview}</div>
                  <div className="sms-preview-meta">
                    <span>{missing.length ? `Fill in: ${missing.map((v) => v.label).join(', ')}` : 'Ready to send'}</span>
                    <span>{preview.length} characters · {smsParts(preview)} SMS</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <footer>
          <button type="button" className="sms-btn sms-btn-light" onClick={onClose} disabled={isSending}>Cancel</button>
          <button type="submit" className="sms-btn sms-btn-primary" disabled={!canSend}>
            {isSending ? <Loader2 size={15} className="sms-spin" /> : <Send size={15} />}
            {isSending ? 'Sending…' : 'Send'}
          </button>
        </footer>
      </form>
    </div>
  );
}
