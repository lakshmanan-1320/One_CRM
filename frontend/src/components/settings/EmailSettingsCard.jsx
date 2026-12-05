import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { AlertTriangle, Link2, Loader2, PlugZap, RefreshCw, Save, Send, Server, ShieldCheck } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import useAuthStore from '../../store/useAuthStore';

const ENDPOINT = '/platform/settings/email';

const STATUS_TEXT = {
  SENDING: 'Sending ticket emails',
  MAIL_DISABLED: 'Email delivery is turned off. Ticket emails are recorded but not sent.',
  NO_DEV_REDIRECT: 'Blocked: set a redirect inbox (required outside production).',
  SMTP_NOT_CONFIGURED: 'Blocked: SMTP host, username, password and from address are required.',
};

const errorMessage = (error, fallback) => {
  const err = error?.response?.data?.error;
  if (err?.details?.length) return err.details.map((d) => d.message).join(' ');
  return err?.message || fallback;
};

function Field({ id, label, hint, children, required }) {
  return (
    <div className="ui-field">
      <label htmlFor={id} className="ui-label">
        {label}
        {required && <span className="es-req" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  );
}

const inputClass = 'ui-input';
const selectClass = 'ui-select';

/**
 * Super Admin → System Settings → Email.
 * Saved values override the server .env and apply without a restart.
 */
export default function EmailSettingsCard() {
  const authUser = useAuthStore((state) => state.user);
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState(null);
  const [password, setPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState('');
  const [loadError, setLoadError] = useState('');

  const applyResponse = (data) => {
    setMeta(data);
    setForm(data.settings);
    setPassword('');
    setClearPassword(false);
  };

  const loadStats = () =>
    axiosClient
      .get(`${ENDPOINT}/stats`)
      .then((res) => setStats(res.data?.data || null))
      .catch(() => setStats(null));

  useEffect(() => {
    axiosClient
      .get(ENDPOINT)
      .then((res) => applyResponse(res.data?.data))
      .catch((error) => setLoadError(errorMessage(error, 'Unable to load email settings.')));
    loadStats();
  }, []);

  useEffect(() => {
    if (!testTo && authUser?.platform_user_email) setTestTo(authUser.platform_user_email);
  }, [authUser, testTo]);

  if (!form) {
    return (
      <section className="ui-card st-section es-loading">
        {loadError ? <span className="es-load-error"><AlertTriangle size={16} /> {loadError}</span> : <span><Loader2 size={16} className="spin" /> Loading email settings...</span>}
      </section>
    );
  }

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Unsaved form values for test actions (password only if typed).
  const draft = () => ({ ...form, port: Number(form.port), ...(password ? { password } : {}) });

  const save = async (event) => {
    event.preventDefault();
    setBusy('save');
    try {
      const payload = { ...form, port: Number(form.port) };
      if (password) payload.password = password;
      if (clearPassword && !password) payload.clear_password = true;
      const res = await axiosClient.put(ENDPOINT, payload);
      applyResponse(res.data?.data);
      toast.success('Email settings saved. Changes apply within a few seconds — no restart needed.');
      loadStats();
    } catch (error) {
      toast.error(errorMessage(error, 'Unable to save email settings.'));
    } finally {
      setBusy('');
    }
  };

  const runTest = async (kind) => {
    setBusy(kind);
    try {
      const res =
        kind === 'connection'
          ? await axiosClient.post(`${ENDPOINT}/test-connection`, { settings: draft() })
          : await axiosClient.post(`${ENDPOINT}/test-email`, { to: testTo, settings: draft() });
      const result = res.data?.data;
      if (result?.ok) toast.success(result.message || 'Done.');
      else toast.error(result?.message || 'Test failed.');
    } catch (error) {
      toast.error(errorMessage(error, 'Test failed.'));
    } finally {
      setBusy('');
    }
  };

  const status = meta.status || {};
  const portSuffix = form.client_portal_port ? `:${form.client_portal_port}` : '';
  const passwordPlaceholder = meta.password_source === 'portal'
    ? '•••••••• saved — leave blank to keep'
    : meta.password_source === 'env'
      ? 'Using server .env value — type to override'
      : 'Not set';

  const statusTone = status.state === 'SENDING' ? 'ok' : status.state === 'BLOCKED' ? 'warn' : 'muted';
  const sent = stats?.last_24h?.SENT || 0;
  const failed = stats?.last_24h?.FAILED || 0;
  const suppressed = stats?.last_24h?.SUPPRESSED || 0;
  const queued = stats?.queued || 0;
  const flowTotal = sent + failed + suppressed + queued || 1;

  return (
    <form onSubmit={save} className="ui-card st-section es-card">
      <header className="st-section-head">
        <div>
          <h2>Email</h2>
          <p>
            SMTP server and delivery rules for ticket notification emails. Saved values override the server
            configuration and take effect without a restart.
          </p>
        </div>
        <span className={`ui-chip ui-chip--${statusTone} es-status`}>
          <span className="ui-chip-dot" aria-hidden="true" />
          {status.state === 'SENDING' ? STATUS_TEXT.SENDING : STATUS_TEXT[status.reason] || status.reason}
        </span>
      </header>

      {!meta.encryption_key_configured && (
        <div className="st-flash st-flash--warn">
          The server has no <code>SETTINGS_ENCRYPTION_KEY</code>, so an SMTP password cannot be saved here yet.
        </div>
      )}
      {meta.password_unreadable && (
        <div className="st-flash st-flash--bad">
          The saved SMTP password can no longer be decrypted (the server encryption key changed). Enter the password again.
        </div>
      )}

      <div className={`st-danger es-toggle ${form.enabled ? 'is-live' : ''}`}>
        <span className="st-danger-icon"><Send size={18} /></span>
        <div>
          <label htmlFor="email-enabled">Send ticket emails</label>
          <p>While off, ticket emails are recorded but never sent, even after turning this on later.</p>
        </div>
        <input id="email-enabled" type="checkbox" role="switch" className="st-switch" checked={form.enabled} onChange={(e) => update('enabled', e.target.checked)} />
      </div>

      <fieldset className="es-group">
        <legend><Server size={14} /> SMTP server</legend>
        <div className="es-grid es-grid--3">
          <Field id="smtp-host" label="Host" required>
            <input id="smtp-host" className={inputClass} value={form.host} placeholder="smtp.hostinger.com" onChange={(e) => update('host', e.target.value)} />
          </Field>
          <Field id="smtp-port" label="Port" required>
            <input id="smtp-port" type="number" min={1} max={65535} className={inputClass} value={form.port} onChange={(e) => update('port', e.target.value)} />
          </Field>
          <Field id="smtp-encryption" label="Encryption" hint="SSL is usually port 465; STARTTLS port 587.">
            <select
              id="smtp-encryption"
              className={selectClass}
              value={form.encryption}
              onChange={(e) => {
                const encryption = e.target.value;
                setForm((c) => ({ ...c, encryption, port: encryption === 'ssl' ? 465 : encryption === 'starttls' ? 587 : c.port }));
              }}
            >
              <option value="ssl">SSL / TLS</option>
              <option value="starttls">STARTTLS</option>
              <option value="none">None (not recommended)</option>
            </select>
          </Field>
          <Field id="smtp-user" label="Username" required>
            <input id="smtp-user" className={inputClass} autoComplete="off" value={form.username} onChange={(e) => update('username', e.target.value)} />
          </Field>
          <Field id="smtp-pass" label="Password" required={!meta.password_set}>
            <input
              id="smtp-pass"
              type="password"
              className={inputClass}
              autoComplete="new-password"
              value={password}
              placeholder={passwordPlaceholder}
              disabled={!meta.encryption_key_configured}
              onChange={(e) => setPassword(e.target.value)}
            />
            {meta.password_source === 'portal' && (
              <label className="es-inline-check">
                <input type="checkbox" checked={clearPassword} onChange={(e) => setClearPassword(e.target.checked)} />
                Remove saved password (fall back to server .env)
              </label>
            )}
          </Field>
          <div className="es-spacer" />
          <Field id="smtp-from" label="From address" required>
            <input id="smtp-from" type="email" className={inputClass} value={form.from_address} onChange={(e) => update('from_address', e.target.value)} />
          </Field>
          <Field id="smtp-from-name" label="From name">
            <input id="smtp-from-name" className={inputClass} maxLength={120} value={form.from_name} onChange={(e) => update('from_name', e.target.value)} />
          </Field>
        </div>
      </fieldset>

      <div className="es-split">
        <fieldset className="es-group">
          <legend><ShieldCheck size={14} /> Safety</legend>
          <Field
            id="smtp-redirect"
            label="Redirect inbox"
            required={meta.redirect_required}
            hint={meta.redirect_required
              ? `This server runs in ${meta.environment}: every email goes to this inbox instead of the real recipient.`
              : 'Optional in production. When set, every email goes here instead of the real recipient.'}
          >
            <input id="smtp-redirect" type="email" className={inputClass} value={form.redirect_to} placeholder="qa-inbox@yourcompany.com" onChange={(e) => update('redirect_to', e.target.value)} />
          </Field>
        </fieldset>

        <fieldset className="es-group">
          <legend><Link2 size={14} /> Links in emails</legend>
          <Field id="link-platform" label="Platform portal URL" required hint={`Staff link: ${form.platform_app_url || '…'}/platform/tickets`}>
            <input id="link-platform" type="url" className={inputClass} value={form.platform_app_url} placeholder="https://admin.yourcompany.com" onChange={(e) => update('platform_app_url', e.target.value)} />
          </Field>
          <div className="es-grid es-grid--2">
            <Field id="link-protocol" label="Client portal protocol">
              <select id="link-protocol" className={selectClass} value={form.client_portal_protocol} onChange={(e) => update('client_portal_protocol', e.target.value)}>
                <option value="https">https</option>
                <option value="http">http</option>
              </select>
            </Field>
            <Field id="link-port" label="Client portal port" hint="Leave empty for the standard port.">
              <input id="link-port" inputMode="numeric" className={inputClass} value={form.client_portal_port} placeholder="(standard)" onChange={(e) => update('client_portal_port', e.target.value.replace(/\D/g, '').slice(0, 5))} />
            </Field>
          </div>
          <p className="es-preview">
            Client link preview: <code>{form.client_portal_protocol}://&lt;tenant-domain&gt;{portSuffix}/support/tickets</code>. The domain
            always comes from each tenant&apos;s own domain record.
          </p>
        </fieldset>
      </div>

      <div className="es-console">
        <div className="es-console-tests">
          <button
            type="button"
            onClick={() => runTest('connection')}
            disabled={Boolean(busy)}
            className="ui-btn ui-btn--secondary"
          >
            {busy === 'connection' ? <Loader2 size={15} className="spin" /> : <PlugZap size={15} />}
            {busy === 'connection' ? 'Testing...' : 'Test connection'}
          </button>
          <div className="es-send">
            <input
              type="email"
              aria-label="Test email recipient"
              className="ui-input"
              value={testTo}
              placeholder="recipient@example.com"
              onChange={(e) => setTestTo(e.target.value)}
            />
            <button
              type="button"
              onClick={() => runTest('email')}
              disabled={Boolean(busy) || !testTo}
              className="ui-btn ui-btn--secondary"
            >
              {busy === 'email' ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
              {busy === 'email' ? 'Sending...' : 'Send test email'}
            </button>
          </div>
        </div>
        <button type="submit" disabled={Boolean(busy)} className="ui-btn ui-btn--primary">
          {busy === 'save' ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
          {busy === 'save' ? 'Saving...' : 'Save email settings'}
        </button>
      </div>
      <p className="es-note">Tests use the values on screen, including unsaved changes. Test emails are limited to 5 per 10 minutes.</p>

      {stats?.available && (
        <div className="es-stats">
          <div className="es-stats-head">
            <b>Delivery (last 24 hours)</b>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={loadStats}><RefreshCw size={13} /> Refresh</button>
          </div>
          <div className="es-flow" aria-hidden="true">
            <i className="es-flow--ok" style={{ flexGrow: sent / flowTotal }} />
            <i className="es-flow--info" style={{ flexGrow: queued / flowTotal }} />
            <i className="es-flow--muted" style={{ flexGrow: suppressed / flowTotal }} />
            <i className="es-flow--bad" style={{ flexGrow: failed / flowTotal }} />
          </div>
          <dl className="es-tiles">
            <div className="es-flow--ok"><dt>Sent</dt><dd>{sent}</dd></div>
            <div className="es-flow--info"><dt>Queued</dt><dd>{queued}</dd></div>
            <div className="es-flow--muted"><dt>Suppressed</dt><dd>{suppressed}</dd></div>
            <div className="es-flow--bad"><dt>Failed</dt><dd>{failed}</dd></div>
          </dl>
          {stats.last_problem && (
            <p className="es-problem">
              <AlertTriangle size={14} />
              <span>
                Latest problem ({new Date(stats.last_problem.updated_at).toLocaleString()}, {stats.last_problem.event_type} to {stats.last_problem.to_email}):{' '}
                {stats.last_problem.last_error || stats.last_problem.status_reason}
              </span>
            </p>
          )}
        </div>
      )}
    </form>
  );
}
