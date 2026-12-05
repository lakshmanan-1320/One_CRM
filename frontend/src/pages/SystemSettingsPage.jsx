import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Braces,
  CheckCircle2,
  ChevronDown,
  Construction,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  MessageSquareText,
  PhoneCall,
  Plug,
  Save,
  Settings2,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import api from '../services/api';
import EmailSettingsCard from '../components/settings/EmailSettingsCard';
import PageHeader from '../components/ui/PageHeader';
import UiEmpty from '../components/ui/UiEmpty';
import './system-settings.css';

const CHANNELS = [
  { label: 'Mail', path: '/platform/mail', icon: Mail, tone: 'orange', text: 'Shared inboxes and outbound mail accounts.' },
  { label: 'SMS', path: '/platform/sms', icon: MessageSquareText, tone: 'info', text: 'SMS providers, sender IDs and templates.' },
  { label: 'Calling', path: '/platform/calling', icon: PhoneCall, tone: 'ok', text: 'Telephony providers, numbers and call logging.' },
  { label: 'WhatsApp', path: '/platform/whatsapp', icon: MessageCircle, tone: 'ok', text: 'WhatsApp Business numbers and conversations.' },
  { label: 'Meetings', path: '/platform/meetings', icon: Video, tone: 'violet', text: 'Calendar and video meeting integrations.' },
];

const GENERAL_SETTING_KEYS = [
  'platform_name',
  'support_email',
  'default_timezone',
  'maintenance_mode',
];

const GENERAL_DEFAULTS = {
  platform_name: '',
  support_email: '',
  default_timezone: 'Asia/Kolkata',
  maintenance_mode: false,
};

export default function SystemSettingsPage() {
  const [settings, setSettings] = useState([]);
  const [general, setGeneral] = useState(GENERAL_DEFAULTS);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [activeSection, setActiveSection] = useState('st-general');

  // Highlight the anchor nav item for the section in view.
  useEffect(() => {
    if (loading || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: '-15% 0px -60% 0px' }
    );
    ['st-general', 'st-email', 'st-channels', 'st-advanced'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [loading]);

  useEffect(() => {
    let mounted = true;

    const loadSettings = async () => {
      try {
        setLoading(true);
        setError('');

        const result = await api.getPlatformSettings();
        const rows = Array.isArray(result) ? result : [];

        if (!mounted) return;

        setSettings(rows);

        const values = Object.fromEntries(
          rows.map((setting) => [
            setting.setting_key,
            setting.setting_value,
          ])
        );

        setGeneral({
          platform_name: values.platform_name ?? GENERAL_DEFAULTS.platform_name,
          support_email: values.support_email ?? GENERAL_DEFAULTS.support_email,
          default_timezone:
            values.default_timezone ?? GENERAL_DEFAULTS.default_timezone,
          maintenance_mode:
            values.maintenance_mode ?? GENERAL_DEFAULTS.maintenance_mode,
        });

        setDrafts(
          Object.fromEntries(
            rows
              .filter(
                (setting) => !GENERAL_SETTING_KEYS.includes(setting.setting_key)
              )
              .map((setting) => [
                setting.setting_key,
                JSON.stringify(setting.setting_value ?? {}, null, 2),
              ])
          )
        );
      } catch (err) {
        if (mounted) {
          setError(
            err.response?.data?.error?.message ||
              err.response?.data?.message ||
              err.message ||
              'Unable to load platform settings.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadSettings();

    return () => {
      mounted = false;
    };
  }, []);

  const updateGeneralField = (key, value) => {
    setGeneral((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const saveGeneralSettings = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');

    try {
      setSavingGeneral(true);

      const result = await api.updateGeneralSettings(general);
      const updatedRows = Array.isArray(result) ? result : [];

      setSettings((current) => {
        const byKey = new Map(current.map((setting) => [
          setting.setting_key,
          setting,
        ]));

        updatedRows.forEach((setting) => {
          byKey.set(setting.setting_key, setting);
        });

        return Array.from(byKey.values());
      });

      setMessage('General Settings saved successfully.');
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          err.message ||
          'Unable to save General Settings.'
      );
    } finally {
      setSavingGeneral(false);
    }
  };

  const saveSetting = async (key) => {
    setError('');
    setMessage('');

    let parsedValue;

    try {
      parsedValue = JSON.parse(drafts[key]);
    } catch {
      setError(`The value for "${key}" is not valid JSON.`);
      return;
    }

    try {
      setSavingKey(key);

      const result = await api.updatePlatformSetting(key, parsedValue);

      setSettings((current) =>
        current.map((setting) =>
          setting.setting_key === key
            ? {
                ...setting,
                setting_value: result?.setting_value ?? parsedValue,
                updated_at: result?.updated_at ?? new Date().toISOString(),
              }
            : setting
        )
      );

      setDrafts((current) => ({
        ...current,
        [key]: JSON.stringify(result?.setting_value ?? parsedValue, null, 2),
      }));

      setMessage(`"${key}" saved successfully.`);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          err.message ||
          `Unable to save "${key}".`
      );
    } finally {
      setSavingKey('');
    }
  };

  const otherSettings = settings.filter(
    (setting) => !GENERAL_SETTING_KEYS.includes(setting.setting_key)
  );

  const sections = [
    { id: 'st-general', label: 'General', icon: SlidersHorizontal, hint: 'Identity & maintenance' },
    { id: 'st-email', label: 'Email delivery', icon: Mail, hint: 'SMTP & safety' },
    { id: 'st-channels', label: 'Channels', icon: Plug, hint: 'Connect sources' },
    { id: 'st-advanced', label: 'Advanced', icon: Braces, hint: `${otherSettings.length} JSON settings` },
  ];

  const jump = (id) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="ui-page st-page">
      <PageHeader
        icon={Settings2}
        crumbs={['Platform', 'System settings']}
        title="System settings"
        subtitle="Manage platform-wide configuration for ONE CRM."
        actions={(
          <span className={`st-mode ${general.maintenance_mode ? 'is-on' : ''}`}>
            <i aria-hidden="true" />
            {general.maintenance_mode ? 'Maintenance mode on' : 'Platform live'}
          </span>
        )}
      />

      {error && (
        <div className="st-flash st-flash--bad" role="alert">
          <AlertTriangle size={16} /> <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}

      {message && (
        <div className="st-flash st-flash--ok" role="status">
          <CheckCircle2 size={16} /> <span>{message}</span>
          <button type="button" onClick={() => setMessage('')} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}

      {loading ? (
        <div className="st-skeleton" aria-busy="true"><span /><span /></div>
      ) : (
        <div className="st-layout">
          <nav className="st-nav" aria-label="Settings sections">
            {sections.map((s) => (
              <button
                type="button"
                key={s.id}
                className={activeSection === s.id ? 'is-on' : ''}
                aria-current={activeSection === s.id ? 'true' : undefined}
                onClick={() => jump(s.id)}
              >
                <span className="st-nav-icon"><s.icon size={16} /></span>
                <span>
                  <b>{s.label}</b>
                  <small>{s.hint}</small>
                </span>
              </button>
            ))}
          </nav>

          <div className="st-sections">
            <form id="st-general" onSubmit={saveGeneralSettings} className="ui-card st-section">
              <header className="st-section-head">
                <div>
                  <h2>General settings</h2>
                  <p>Configure the platform identity, support contact, timezone, and maintenance mode.</p>
                </div>
              </header>

              <div className="st-grid">
                <label className="ui-field" htmlFor="platform-name">
                  <span>Platform name</span>
                  <input
                    id="platform-name"
                    type="text"
                    className="ui-input"
                    value={general.platform_name}
                    onChange={(event) => updateGeneralField('platform_name', event.target.value)}
                    required
                    minLength={2}
                    maxLength={100}
                  />
                </label>

                <label className="ui-field" htmlFor="support-email">
                  <span>Support email</span>
                  <input
                    id="support-email"
                    type="email"
                    className="ui-input"
                    value={general.support_email}
                    onChange={(event) => updateGeneralField('support_email', event.target.value)}
                    required
                  />
                </label>

                <label className="ui-field" htmlFor="default-timezone">
                  <span>Default timezone</span>
                  <input
                    id="default-timezone"
                    type="text"
                    className="ui-input"
                    value={general.default_timezone}
                    onChange={(event) => updateGeneralField('default_timezone', event.target.value)}
                    required
                    maxLength={80}
                    placeholder="Asia/Kolkata"
                  />
                  <small>Use an IANA timezone name, such as Asia/Kolkata.</small>
                </label>

                <div className="st-preview" aria-hidden="true">
                  <span className="st-preview-logo">{(general.platform_name || 'ON').slice(0, 2).toUpperCase()}</span>
                  <div>
                    <b>{general.platform_name || 'Platform name'}</b>
                    <small>{general.support_email || 'support@…'} · {general.default_timezone || '—'}</small>
                  </div>
                </div>
              </div>

              <div className={`st-danger ${general.maintenance_mode ? 'is-on' : ''}`}>
                <span className="st-danger-icon"><Construction size={18} /></span>
                <div>
                  <label htmlFor="maintenance-mode">Maintenance mode</label>
                  <p>Save this setting to enable or disable the maintenance flag.</p>
                </div>
                <input
                  id="maintenance-mode"
                  type="checkbox"
                  role="switch"
                  className="st-switch"
                  checked={general.maintenance_mode}
                  onChange={(event) => updateGeneralField('maintenance_mode', event.target.checked)}
                />
              </div>

              <footer className="st-section-foot">
                <button type="submit" disabled={savingGeneral} className="ui-btn ui-btn--primary">
                  {savingGeneral ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                  {savingGeneral ? 'Saving...' : 'Save general settings'}
                </button>
              </footer>
            </form>

            <div id="st-email" className="st-anchor">
              <EmailSettingsCard />
            </div>

            <section id="st-channels" className="ui-card st-section">
              <header className="st-section-head">
                <div>
                  <h2>Communication channels</h2>
                  <p>Each channel is configured on its own page. Connect a source to start routing messages.</p>
                </div>
              </header>
              <div className="st-sources">
                {CHANNELS.map((c) => (
                  <Link key={c.path} to={c.path} className="st-source">
                    <span className={`st-source-icon st-source-icon--${c.tone}`}><c.icon size={20} /></span>
                    <b>{c.label}</b>
                    <small>{c.text}</small>
                    <span className="st-source-cta">Connect source <ArrowUpRight size={14} /></span>
                  </Link>
                ))}
              </div>
            </section>

            <section id="st-advanced" className="ui-card st-section">
              <header className="st-section-head">
                <div>
                  <h2>Other platform settings</h2>
                  <p>Advanced settings are shown in JSON format.</p>
                </div>
              </header>

              {otherSettings.length === 0 ? (
                <UiEmpty icon={Braces} title="Nothing else configured" text="No other platform settings are configured." />
              ) : (
                <div className="st-json-list">
                  {otherSettings.map((setting) => {
                    let valid = true;
                    try { JSON.parse(drafts[setting.setting_key] ?? ''); } catch { valid = false; }
                    return (
                      <details key={setting.setting_key} className="st-json">
                        <summary>
                          <span className="st-json-icon">{setting.is_encrypted ? <Lock size={15} /> : <Braces size={15} />}</span>
                          <span className="st-json-title">
                            <b>{setting.setting_key}</b>
                            <small>
                              Last updated:{' '}
                              {setting.updated_at ? new Date(setting.updated_at).toLocaleString() : '—'}
                            </small>
                          </span>
                          <span className={`ui-chip ${setting.is_encrypted ? 'ui-chip--warn' : 'ui-chip--muted'}`}>
                            {setting.is_encrypted ? 'Encrypted' : 'JSON'}
                          </span>
                          <ChevronDown size={16} className="st-json-chev" />
                        </summary>

                        {setting.is_encrypted ? (
                          <p className="st-json-locked">
                            This setting is encrypted. Editing is disabled in this interface to avoid exposing its value.
                          </p>
                        ) : (
                          <div className="st-json-body">
                            <label className="ui-field" htmlFor={`setting-${setting.id}`}>
                              <span>Setting value</span>
                              <textarea
                                id={`setting-${setting.id}`}
                                value={drafts[setting.setting_key] ?? ''}
                                onChange={(event) =>
                                  setDrafts((current) => ({
                                    ...current,
                                    [setting.setting_key]: event.target.value,
                                  }))
                                }
                                rows={6}
                                spellCheck={false}
                                className={`ui-input st-code ${valid ? '' : 'is-invalid'}`}
                                aria-invalid={!valid}
                              />
                              <small className={valid ? '' : 'ui-field-error'}>{valid ? 'Valid JSON' : 'Not valid JSON yet'}</small>
                            </label>
                            <div className="st-json-actions">
                              <button
                                type="button"
                                onClick={() => saveSetting(setting.setting_key)}
                                disabled={savingKey === setting.setting_key}
                                className="ui-btn ui-btn--secondary"
                              >
                                {savingKey === setting.setting_key ? 'Saving...' : 'Save setting'}
                              </button>
                            </div>
                          </div>
                        )}
                      </details>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
