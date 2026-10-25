import { useEffect, useState } from 'react';
import api from '../services/api';
import EmailSettingsCard from '../components/settings/EmailSettingsCard';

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

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">System Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage platform-wide configuration for ONE CRM.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border bg-white p-6 text-sm text-gray-500">
          Loading settings...
        </div>
      ) : (
        <>
          <form
            onSubmit={saveGeneralSettings}
            className="space-y-5 rounded-lg border bg-white p-5"
          >
            <div>
              <h2 className="text-lg font-semibold">General Settings</h2>
              <p className="mt-1 text-sm text-gray-500">
                Configure the platform identity, support contact, timezone, and
                maintenance mode.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="platform-name"
                  className="mb-1 block text-sm font-medium"
                >
                  Platform Name
                </label>
                <input
                  id="platform-name"
                  type="text"
                  value={general.platform_name}
                  onChange={(event) =>
                    updateGeneralField('platform_name', event.target.value)
                  }
                  required
                  minLength={2}
                  maxLength={100}
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="support-email"
                  className="mb-1 block text-sm font-medium"
                >
                  Support Email
                </label>
                <input
                  id="support-email"
                  type="email"
                  value={general.support_email}
                  onChange={(event) =>
                    updateGeneralField('support_email', event.target.value)
                  }
                  required
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="default-timezone"
                  className="mb-1 block text-sm font-medium"
                >
                  Default Timezone
                </label>
                <input
                  id="default-timezone"
                  type="text"
                  value={general.default_timezone}
                  onChange={(event) =>
                    updateGeneralField('default_timezone', event.target.value)
                  }
                  required
                  maxLength={80}
                  placeholder="Asia/Kolkata"
                  className="w-full rounded-md border px-3 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Use an IANA timezone name, such as Asia/Kolkata.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-md border p-4">
                <div>
                  <label
                    htmlFor="maintenance-mode"
                    className="block text-sm font-medium"
                  >
                    Maintenance Mode
                  </label>
                  <p className="mt-1 text-xs text-gray-500">
                    Save this setting to enable or disable the maintenance flag.
                  </p>
                </div>

                <input
                  id="maintenance-mode"
                  type="checkbox"
                  checked={general.maintenance_mode}
                  onChange={(event) =>
                    updateGeneralField(
                      'maintenance_mode',
                      event.target.checked
                    )
                  }
                  className="h-4 w-4"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingGeneral}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingGeneral ? 'Saving...' : 'Save General Settings'}
              </button>
            </div>
          </form>

          <EmailSettingsCard />

          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold">Other Platform Settings</h2>
              <p className="mt-1 text-sm text-gray-500">
                Advanced settings are shown in JSON format.
              </p>
            </div>

            {otherSettings.length === 0 ? (
              <div className="rounded-lg border bg-white p-5 text-sm text-gray-500">
                No other platform settings are configured.
              </div>
            ) : (
              <div className="grid gap-4">
                {otherSettings.map((setting) => (
                  <section
                    key={setting.setting_key}
                    className="rounded-lg border bg-white p-5"
                  >
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{setting.setting_key}</h3>
                        <p className="mt-1 text-xs text-gray-500">
                          Last updated:{' '}
                          {setting.updated_at
                            ? new Date(setting.updated_at).toLocaleString()
                            : '—'}
                        </p>
                      </div>

                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
                        {setting.is_encrypted ? 'Encrypted' : 'JSON'}
                      </span>
                    </div>

                    {setting.is_encrypted ? (
                      <p className="text-sm text-amber-700">
                        This setting is encrypted. Editing is disabled in this
                        interface to avoid exposing its value.
                      </p>
                    ) : (
                      <>
                        <label
                          className="mb-2 block text-sm font-medium"
                          htmlFor={`setting-${setting.id}`}
                        >
                          Setting value
                        </label>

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
                          className="w-full rounded-md border px-3 py-2 font-mono text-sm"
                        />

                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => saveSetting(setting.setting_key)}
                            disabled={savingKey === setting.setting_key}
                            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {savingKey === setting.setting_key
                              ? 'Saving...'
                              : 'Save Setting'}
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}