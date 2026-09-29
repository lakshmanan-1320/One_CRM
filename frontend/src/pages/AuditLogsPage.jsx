import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';

const formatDate = (value) => {
  if (!value) return '—';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const formatValue = (value) => {
  if (value == null) return '—';

  if (typeof value === 'string') return value;

  return JSON.stringify(value, null, 2);
};

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    let mounted = true;

    const loadLogs = async () => {
      try {
        setLoading(true);
        setError('');

        const result = await api.getAuditLogs();

        if (mounted) {
          setLogs(Array.isArray(result) ? result : []);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err.response?.data?.message ||
              err.message ||
              'Unable to load audit logs.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadLogs();

    return () => {
      mounted = false;
    };
  }, []);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return logs;

    return logs.filter((log) =>
      [
        log.action,
        log.module,
        log.entity_type,
        log.entity_id,
        log.platform_user_id,
        log.ip_address,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }, [logs, search]);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Audit Logs</h1>
        <p className="mt-1 text-sm text-gray-500">
          Review activity performed across the platform.
        </p>
      </div>

      <div className="rounded-lg border bg-white p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search action, module, user, entity, or IP..."
            className="w-full max-w-md rounded-md border px-3 py-2 text-sm"
          />

          <span className="text-sm text-gray-500">
            {filteredLogs.length} records
          </span>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-gray-500">
            Loading audit logs...
          </p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-red-600">{error}</p>
        ) : filteredLogs.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            No audit logs found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-gray-600">
                  <th className="px-3 py-3 font-medium">Date & Time</th>
                  <th className="px-3 py-3 font-medium">Action</th>
                  <th className="px-3 py-3 font-medium">Module</th>
                  <th className="px-3 py-3 font-medium">Entity</th>
                  <th className="px-3 py-3 font-medium">Platform User</th>
                  <th className="px-3 py-3 font-medium">IP Address</th>
                  <th className="px-3 py-3 font-medium">Details</th>
                </tr>
              </thead>

              <tbody>
                {filteredLogs.map((log) => (
                  <tr
                    key={log.platform_audit_log_id}
                    className="border-b last:border-0 hover:bg-gray-50"
                  >
                    <td className="whitespace-nowrap px-3 py-3">
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-3 py-3">{log.action || '—'}</td>
                    <td className="px-3 py-3">{log.module || '—'}</td>
                    <td className="px-3 py-3">
                      {log.entity_type || '—'}
                      {log.entity_id ? ` · ${log.entity_id}` : ''}
                    </td>
                    <td className="px-3 py-3">
                      {log.platform_user_id || '—'}
                    </td>
                    <td className="px-3 py-3">{log.ip_address || '—'}</td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-log-title"
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="audit-log-title" className="text-lg font-semibold">
                Audit Log Details
              </h2>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100"
                aria-label="Close details"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <section>
                <h3 className="mb-2 font-semibold">Old Data</h3>
                <pre className="overflow-x-auto rounded bg-gray-50 p-3 text-xs">
                  {formatValue(selectedLog.old_data)}
                </pre>
              </section>

              <section>
                <h3 className="mb-2 font-semibold">New Data</h3>
                <pre className="overflow-x-auto rounded bg-gray-50 p-3 text-xs">
                  {formatValue(selectedLog.new_data)}
                </pre>
              </section>

              <section>
                <h3 className="mb-2 font-semibold">User Agent</h3>
                <p className="break-words text-gray-600">
                  {selectedLog.user_agent || '—'}
                </p>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}