import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import useAuthStore from '../../store/useAuthStore';

const ENDPOINT = '/platform/settings/email';

const STATUS_STYLES = {
  SENDING: 'border-green-200 bg-green-50 text-green-700',
  DISABLED: 'border-gray-200 bg-gray-50 text-gray-600',
  BLOCKED: 'border-amber-200 bg-amber-50 text-amber-800',
};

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
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

const inputClass = 'w-full rounded-md border px-3 py-2 text-sm';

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
      <section className="rounded-lg border bg-white p-5 text-sm text-gray-500">
        {loadError || 'Loading email settings...'}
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

  return (
    <form onSubmit={save} className="space-y-5 rounded-lg border bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Email</h2>
          <p className="mt-1 text-sm text-gray-500">
            SMTP server and delivery rules for ticket notification emails. Saved values override the server
            configuration and take effect without a restart.
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-medium ${STATUS_STYLES[status.state] || STATUS_STYLES.DISABLED}`}>
          {status.state === 'SENDING' ? STATUS_TEXT.SENDING : STATUS_TEXT[status.reason] || status.reason}
        </span>
      </div>

      {!meta.encryption_key_configured && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          The server has no <code>SETTINGS_ENCRYPTION_KEY</code>, so an SMTP password cannot be saved here yet.
        </div>
      )}
      {meta.password_unreadable && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          The saved SMTP password can no longer be decrypted (the server encryption key changed). Enter the password again.
        </div>
      )}

      <div className="flex items-center justify-between rounded-md border p-4">
        <div>
          <label htmlFor="email-enabled" className="block text-sm font-medium">Send ticket emails</label>
          <p className="mt-1 text-xs text-gray-500">
            While off, ticket emails are recorded but never sent, even after turning this on later.
          </p>
        </div>
        <input id="email-enabled" type="checkbox" className="h-4 w-4" checked={form.enabled} onChange={(e) => update('enabled', e.target.checked)} />
      </div>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-gray-700">SMTP server</legend>
        <div className="grid gap-4 md:grid-cols-3">
          <Field id="smtp-host" label="Host" required>
            <input id="smtp-host" className={inputClass} value={form.host} placeholder="smtp.hostinger.com" onChange={(e) => update('host', e.target.value)} />
          </Field>
          <Field id="smtp-port" label="Port" required>
            <input id="smtp-port" type="number" min={1} max={65535} className={inputClass} value={form.port} onChange={(e) => update('port', e.target.value)} />
          </Field>
          <Field id="smtp-encryption" label="Encryption" hint="SSL is usually port 465; STARTTLS port 587.">
            <select
              id="smtp-encryption"
              className={inputClass}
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
              <label className="mt-1 flex items-center gap-2 text-xs text-gray-600">
                <input type="checkbox" checked={clearPassword} onChange={(e) => setClearPassword(e.target.checked)} />
                Remove saved password (fall back to server .env)
              </label>
            )}
          </Field>
          <div />
          <Field id="smtp-from" label="From address" required>
            <input id="smtp-from" type="email" className={inputClass} value={form.from_address} onChange={(e) => update('from_address', e.target.value)} />
          </Field>
          <Field id="smtp-from-name" label="From name">
            <input id="smtp-from-name" className={inputClass} maxLength={120} value={form.from_name} onChange={(e) => update('from_name', e.target.value)} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-gray-700">Safety</legend>
        <div className="grid gap-4 md:grid-cols-2">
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
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-gray-700">Links in emails</legend>
        <div className="grid gap-4 md:grid-cols-3">
          <Field id="link-platform" label="Platform portal URL" required hint={`Staff link: ${form.platform_app_url || '…'}/platform/tickets`}>
            <input id="link-platform" type="url" className={inputClass} value={form.platform_app_url} placeholder="https://admin.yourcompany.com" onChange={(e) => update('platform_app_url', e.target.value)} />
          </Field>
          <Field id="link-protocol" label="Client portal protocol">
            <select id="link-protocol" className={inputClass} value={form.client_portal_protocol} onChange={(e) => update('client_portal_protocol', e.target.value)}>
              <option value="https">https</option>
              <option value="http">http</option>
            </select>
          </Field>
          <Field id="link-port" label="Client portal port" hint="Leave empty for the standard port.">
            <input id="link-port" inputMode="numeric" className={inputClass} value={form.client_portal_port} placeholder="(standard)" onChange={(e) => update('client_portal_port', e.target.value.replace(/\D/g, '').slice(0, 5))} />
          </Field>
        </div>
        <p className="text-xs text-gray-500">
          Client link preview: <code>{form.client_portal_protocol}://&lt;tenant-domain&gt;{portSuffix}/support/tickets</code>. The domain
          always comes from each tenant&apos;s own domain record.
        </p>
      </fieldset>

      <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={() => runTest('connection')}
            disabled={Boolean(busy)}
            className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-60"
          >
            {busy === 'connection' ? 'Testing...' : 'Test connection'}
          </button>
          <input
            type="email"
            aria-label="Test email recipient"
            className="w-56 rounded-md border px-3 py-2 text-sm"
            value={testTo}
            placeholder="recipient@example.com"
            onChange={(e) => setTestTo(e.target.value)}
          />
          <button
            type="button"
            onClick={() => runTest('email')}
            disabled={Boolean(busy) || !testTo}
            className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-60"
          >
            {busy === 'email' ? 'Sending...' : 'Send test email'}
          </button>
        </div>
        <button
          type="submit"
          disabled={Boolean(busy)}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy === 'save' ? 'Saving...' : 'Save Email Settings'}
        </button>
      </div>
      <p className="text-xs text-gray-500">Tests use the values on screen, including unsaved changes. Test emails are limited to 5 per 10 minutes.</p>

      {stats?.available && (
        <div className="rounded-md border bg-gray-50 p-4 text-sm">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium">Delivery (last 24 hours)</span>
            <button type="button" className="text-xs text-blue-600 hover:underline" onClick={loadStats}>Refresh</button>
          </div>
          <div className="flex flex-wrap gap-4 text-gray-700">
            <span>Sent: <strong>{stats.last_24h.SENT || 0}</strong></span>
            <span>Queued: <strong>{stats.queued}</strong></span>
            <span>Failed: <strong>{stats.last_24h.FAILED || 0}</strong></span>
            <span>Suppressed: <strong>{stats.last_24h.SUPPRESSED || 0}</strong></span>
          </div>
          {stats.last_problem && (
            <p className="mt-2 text-xs text-red-700">
              Latest problem ({new Date(stats.last_problem.updated_at).toLocaleString()}, {stats.last_problem.event_type} to {stats.last_problem.to_email}):{' '}
              {stats.last_problem.last_error || stats.last_problem.status_reason}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
