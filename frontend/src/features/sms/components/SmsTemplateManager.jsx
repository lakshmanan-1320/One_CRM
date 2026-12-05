/**
 * frontend/src/features/sms/components/SmsTemplateManager.jsx
 *
 * Approved message templates a company can send.
 * Usable by both:
 *   1. Super Admin (Platform setup: PlatformSmsPage)
 *   2. Client Admin (Workspace: SmsMessagesPage -> Templates tab)
 *
 * Allows:
 * - Entering a Template ID (from provider or custom identifier).
 * - Entering / Editing custom message body text with ##placeholders##.
 * - Mapping placeholders to lead / user / company fields.
 * - Toggling active status and deleting templates.
 */

import React, { useEffect, useState } from 'react';
import { Plus, Loader2, Save, Trash2, FileText, AlertCircle, Edit3, Eye } from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useSmsSetupStore } from '../store/useSmsSetupStore';
import { TemplateText } from './SmsStatus';

function extractVariableKeys(text) {
  const keys = new Set();
  const raw = String(text || '');
  for (const match of raw.matchAll(/##\s*([A-Za-z0-9_]+)\s*##/g)) keys.add(match[1]);
  for (const match of raw.matchAll(/\{#?\s*([A-Za-z0-9_]+)\s*#?\}/g)) keys.add(match[1]);
  for (const match of raw.matchAll(/\{(F\d+|fn|sn)#*\}/gi)) keys.add(match[1]);
  return [...keys];
}

function humanizeKey(key) {
  const match = /^var(\d+)$/i.exec(key);
  if (match) return `Value ${match[1]}`;
  return String(key).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function guessSource(key) {
  const k = String(key).toLowerCase();
  if (k === 'fn' || k === 'f0') return 'lead.name';
  if (k === 'sn') return '';
  if (k === 'f1') return 'company.name';
  if (/company|org|brand|business/.test(k)) return 'company.name';
  if (/agent|sender|executive|staff|user/.test(k)) return 'user.name';
  if (/phone|mobile/.test(k)) return 'lead.phone';
  if (/email|mail/.test(k)) return 'lead.email';
  if (/name/.test(k)) return 'lead.name';
  return '';
}

function TemplateEditor({
  template,
  variableSources = [],
  busy = false,
  onUpdateTemplate,
  onRemoveTemplate,
}) {
  const setupStore = useSmsSetupStore();
  const updateFn = onUpdateTemplate || setupStore.updateTemplate;
  const removeFn = onRemoveTemplate || setupStore.removeTemplate;

  const [draft, setDraft] = useState(template);
  const [isEditingBody, setIsEditingBody] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setDraft(template);
  }, [template]);

  const dirty =
    draft.name !== template.name ||
    (draft.body || '') !== (template.body || '') ||
    draft.dltTemplateId !== template.dltTemplateId ||
    draft.isActive !== template.isActive ||
    JSON.stringify(draft.variables) !== JSON.stringify(template.variables);

  const labels = Object.fromEntries((draft.variables || []).map((v) => [v.key, v.label]));

  const handleBodyChange = (newBody) => {
    const keys = extractVariableKeys(newBody);
    const existingMap = new Map((draft.variables || []).map((v) => [v.key, v]));
    const newVars = keys.map((key) => existingMap.get(key) || {
      key,
      label: humanizeKey(key),
      mapTo: guessSource(key),
    });

    setDraft((curr) => ({
      ...curr,
      body: newBody,
      variables: newVars,
    }));
  };

  const setVariable = (key, field, value) => setDraft((current) => ({
    ...current,
    variables: (current.variables || []).map((v) => (v.key === key ? { ...v, [field]: value } : v)),
  }));

  const save = async () => {
    const result = await updateFn(template.templateId, {
      name: draft.name.trim(),
      body: draft.body,
      dltTemplateId: draft.dltTemplateId?.trim() || null,
      variables: draft.variables,
      isActive: draft.isActive,
    });
    if (result.success) {
      toast.success('Template saved.');
      setIsEditingBody(false);
    } else {
      toast.error(result.error);
    }
  };

  const remove = async () => {
    const result = await removeFn(template.templateId);
    setConfirmRemove(false);
    if (result.success) toast.success('Template removed.');
    else toast.error(result.error);
  };

  return (
    <article className={`sms-template ${draft.isActive ? '' : 'inactive'}`}>
      <div className="sms-template-head">
        <div style={{ flex: '1 1 260px' }}>
          <input
            className="sms-input"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            aria-label="Template name"
            style={{ fontWeight: 700 }}
          />
          <small>
            Template ID: <code>{template.providerTemplateId}</code>
            {template.dltTemplateId ? ` · DLT ${template.dltTemplateId}` : ''}
          </small>
        </div>
        <label className="sms-switch">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
          />
          Available to the team
        </label>
      </div>

      <div style={{ display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--pa-text-2, #475569)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
            Message Text
          </span>
          <button
            type="button"
            className="sms-btn sms-btn-light sms-btn-sm"
            onClick={() => setIsEditingBody(!isEditingBody)}
            style={{ padding: '3px 8px', fontSize: 11.5 }}
          >
            {isEditingBody ? <><Eye size={13} /> Preview text</> : <><Edit3 size={13} /> Edit message text</>}
          </button>
        </div>

        {isEditingBody ? (
          <div>
            <textarea
              className="sms-textarea"
              value={draft.body ?? ''}
              onChange={(e) => handleBodyChange(e.target.value)}
              placeholder="e.g. Hello ##name##, your meeting with ##company## is confirmed."
              rows={3}
            />
            <small className="muted" style={{ display: 'block', marginTop: 4 }}>
              Use <code>##placeholder##</code> for dynamic variables (e.g. <code>##name##</code>, <code>##company##</code>).
            </small>
          </div>
        ) : (
          <div className="sms-template-body">
            <TemplateText body={draft.body} labels={labels} />
          </div>
        )}
      </div>

      {draft.variables && draft.variables.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="sms-var-head"><span>Value</span><span>Shown as</span><span>Filled with</span></div>
          {draft.variables.map((variable) => (
            <div className="sms-var-row" key={variable.key}>
              <code title={variable.key}>{variable.key}</code>
              <input
                className="sms-input"
                value={variable.label}
                onChange={(e) => setVariable(variable.key, 'label', e.target.value)}
                aria-label={`Name for ${variable.key}`}
              />
              <select
                className="sms-select"
                value={variable.mapTo || ''}
                onChange={(e) => setVariable(variable.key, 'mapTo', e.target.value)}
                aria-label={`Source for ${variable.key}`}
              >
                {(variableSources || []).map((source) => (
                  <option key={source.value} value={source.value}>{source.label}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      <div className="sms-actions">
        <button
          type="button"
          className="sms-btn sms-btn-primary sms-btn-sm"
          disabled={!dirty || busy || !draft.name.trim()}
          onClick={save}
        >
          {busy ? <Loader2 size={14} className="sms-spin" /> : <Save size={14} />} Save changes
        </button>
        {dirty && (
          <button
            type="button"
            className="sms-btn sms-btn-light sms-btn-sm"
            disabled={busy}
            onClick={() => { setDraft(template); setIsEditingBody(false); }}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          className="sms-btn sms-btn-danger sms-btn-sm"
          disabled={busy}
          onClick={() => setConfirmRemove(true)}
          style={{ marginLeft: 'auto' }}
        >
          <Trash2 size={14} /> Remove
        </button>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        tone="danger"
        title="Remove this template?"
        confirmLabel="Remove"
        loading={busy}
        onConfirm={remove}
        onCancel={() => setConfirmRemove(false)}
      >
        The team will no longer be able to send “{template.name}”. Messages already sent are kept.
      </ConfirmDialog>
    </article>
  );
}

export default function SmsTemplateManager({
  templates: propsTemplates,
  variableSources: propsVariableSources,
  busyTemplateId: propsBusyTemplateId,
  onAddTemplate,
  onUpdateTemplate,
  onRemoveTemplate,
  isTenantView = false,
}) {
  const setupStore = useSmsSetupStore();

  const isSuperAdminMode = !isTenantView && !onAddTemplate;
  const templates = isSuperAdminMode ? (setupStore.setup?.templates || []) : (propsTemplates || []);
  const variableSources = isSuperAdminMode ? (setupStore.options?.variableSources || []) : (propsVariableSources || []);
  const busyId = isSuperAdminMode ? setupStore.busyTemplateId : propsBusyTemplateId;
  const addFn = isSuperAdminMode ? setupStore.addTemplate : onAddTemplate;

  const [providerTemplateId, setProviderTemplateId] = useState('');
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [dltTemplateId, setDltTemplateId] = useState('');

  if (isSuperAdminMode && !setupStore.setup?.config) {
    return (
      <div className="sms-notice tone-blue">
        <AlertCircle size={16} />
        <span>Save the SMS account first, then add message templates.</span>
      </div>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    if (!providerTemplateId.trim() && !body.trim()) {
      toast.error('Please enter the message text or a Template ID.');
      return;
    }
    const result = await addFn({
      providerTemplateId: providerTemplateId.trim() || undefined,
      name: name.trim() || null,
      body: body.trim() || null,
      dltTemplateId: dltTemplateId.trim() || null,
    });
    if (result.success) {
      toast.success('Template added successfully.');
      setProviderTemplateId('');
      setName('');
      setBody('');
      setDltTemplateId('');
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="sms-section">
      <form className="sms-template" onSubmit={submit} style={{ background: 'var(--pa-fill-1, #fcfcfd)' }}>
        <div>
          <h3 style={{ margin: 0, font: "700 14px 'Plus Jakarta Sans', sans-serif" }}>Add a message template</h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
            {isTenantView
              ? 'Create a message template for your workspace. You can write your own message text with dynamic variables.'
              : 'Add an SMS template. You can type custom template text or load from the SMS provider.'}
          </p>
        </div>

        <div className="sms-form-grid">
          <label className="sms-field">
            Template ID / Code <span style={{ fontWeight: 500, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span>
            <input
              className="sms-input"
              value={providerTemplateId}
              onChange={(e) => setProviderTemplateId(e.target.value)}
              placeholder="Auto-generated if blank"
            />
          </label>
          <label className="sms-field">
            Template Name <span style={{ fontWeight: 500, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span>
            <input
              className="sms-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Welcome Lead"
              maxLength={120}
            />
          </label>

          <label className="sms-field full">
            Message text
            <textarea
              className="sms-textarea"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="e.g. Hello ##name##, thank you for your interest in ##company##. We have assigned a dedicated representative to assist you."
              rows={3}
            />
            <small className="muted">
              Use <code>##variable_name##</code> for placeholders that will be filled automatically when sending (e.g. <code>##name##</code>, <code>##company##</code>, <code>##phone##</code>).
            </small>
          </label>

          <label className="sms-field">
            DLT Template ID <span style={{ fontWeight: 500, color: 'var(--pa-text-4, #94a3b8)' }}>(optional for Indian DLT)</span>
            <input
              className="sms-input"
              value={dltTemplateId}
              onChange={(e) => setDltTemplateId(e.target.value)}
              placeholder="e.g. 1107161585642"
              maxLength={40}
            />
          </label>
        </div>

        <div className="sms-actions">
          <button
            type="submit"
            className="sms-btn sms-btn-primary"
            disabled={busyId === 'new' || (!providerTemplateId.trim() && !body.trim())}
          >
            {busyId === 'new' ? <Loader2 size={15} className="sms-spin" /> : <Plus size={15} />} Add template
          </button>
        </div>
      </form>

      {templates.length === 0 ? (
        <div className="sms-empty">
          <FileText size={28} />
          <strong>No templates yet</strong>
          <span>The team can only send messages from templates you add here.</span>
        </div>
      ) : (
        templates.map((template) => (
          <TemplateEditor
            key={template.templateId}
            template={template}
            variableSources={variableSources}
            busy={busyId === template.templateId}
            onUpdateTemplate={onUpdateTemplate}
            onRemoveTemplate={onRemoveTemplate}
          />
        ))
      )}
    </div>
  );
}
