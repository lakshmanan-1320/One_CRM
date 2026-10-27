import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import Pagination from '../components/ui/Pagination';

const formatDate = (value) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatAction = (log) => {
  if (log.message) return log.message;

  if (!log.action) return 'System activity';

  return log.action
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatModule = (module) => {
  if (!module) return '—';

  return module
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatEntity = (entity) => {
  if (!entity) return '—';

  return entity
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const getActionStyle = (category) => {
  switch (category) {
    case 'CREATE':
      return 'bg-green-50 text-green-700 border-green-200';

    case 'UPDATE':
      return 'bg-blue-50 text-blue-700 border-blue-200';

    case 'DELETE':
      return 'bg-red-50 text-red-700 border-red-200';

    case 'SECURITY':
      return 'bg-purple-50 text-purple-700 border-purple-200';

    default:
      return 'bg-gray-50 text-gray-700 border-gray-200';
  }
};

const getTarget = (log) => {
  if (log.target) {
    return log.target;
  }

  const data = log.new_data || {};
  return data.user || data.platform_user || data.client || null;
};

const getTargetName = (log) => {
  const target = getTarget(log);

  if (target?.name) return target.name;
  if (target?.email) return target.email;

  if (
    log.entity_type === 'PLATFORM_USER' &&
    log.entity_id
  ) {
    return 'Platform User';
  }

  if (log.entity_type === 'TENANT') {
    return 'Client';
  }

  return formatEntity(log.entity_type);
};

const getTargetSecondary = (log) => {
  const target = getTarget(log);

  if (target?.email) return target.email;

  if (log.entity_id) {
    return `ID: ${log.entity_id}`;
  }

  return null;
};

const getPerformedBy = (log) => {
  if (log.performedBy?.name) {
    return log.performedBy.name;
  }

  return 'Platform User';
};

const getPerformedByEmail = (log) => {
  if (log.performedBy?.email) {
    return log.performedBy.email;
  }

  return null;
};

const prettyKey = (key) => {
  if (!key) return '';

  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const renderChangeValue = (value) => {
  if (value === null || value === undefined) {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
};

const buildChanges = (log) => {
  const oldData = log.oldData ?? log.old_data;
  const newData = log.newData ?? log.new_data;

  if (!oldData && !newData) {
    return [];
  }

  const oldObject =
    oldData && typeof oldData === 'object'
      ? oldData
      : {};

  const newObject =
    newData && typeof newData === 'object'
      ? newData
      : {};

  const nestedOld =
    oldObject.user ||
    oldObject.platform_user ||
    oldObject.client ||
    oldObject;

  const nestedNew =
    newObject.user ||
    newObject.platform_user ||
    newObject.client ||
    newObject;

  const keys = Array.from(
    new Set([
      ...Object.keys(nestedOld || {}),
      ...Object.keys(nestedNew || {}),
    ])
  );

  return keys
    .filter(
      (key) =>
        key !== 'password' &&
        key !== 'passwordHash' &&
        key !== 'password_hash'
    )
    .map((key) => ({
      key,
      oldValue: nestedOld?.[key],
      newValue: nestedNew?.[key],
    }));
};

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  // Reset page to 1 when search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  useEffect(() => {
    let mounted = true;

    const loadLogs = async () => {
      try {
        setLoading(true);
        setError('');

        const result = await api.getAuditLogs({
          page: currentPage,
          limit: pageSize,
          search: search.trim(),
        });

        if (mounted) {
          const list = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
          setLogs(list);
          if (result?.pagination) {
            setPagination(result.pagination);
          } else {
            setPagination({
              page: currentPage,
              limit: pageSize,
              total: list.length,
              totalPages: 1,
            });
          }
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
        if (mounted) {
          setLoading(false);
        }
      }
    };

    loadLogs();

    return () => {
      mounted = false;
    };
  }, [currentPage, pageSize, search]);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) {
      return logs;
    }

    return logs.filter((log) => {
      const target = getTarget(log);

      const values = [
        log.action,
        log.message,
        log.module,
        log.entity_type,
        log.entity_id,
        log.platform_user_id,
        log.ip_address,

        log.performedBy?.name,
        log.performedBy?.email,

        target?.name,
        target?.email,
      ];

      return values
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(query)
        );
    });
  }, [logs, search]);

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span>Workspace</span>
          <span>/</span>
          <span>Super Admin</span>
        </div>

        <h1 className="mt-2 text-2xl font-semibold text-gray-900">
          Audit Logs
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Review important activity performed across the platform.
        </p>
      </div>

      {/* Main card */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {/* Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4">
          <div className="relative w-full max-w-md">
            <input
              type="search"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search action, user, module, target, or IP..."
              className="w-full rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
            />
          </div>

          <span className="text-sm text-gray-500">
            {pagination.total ?? logs.length} records
          </span>
        </div>

        {/* Loading */}
        {loading && (
          <div className="py-16 text-center">
            <p className="text-sm text-gray-500">
              Loading audit logs...
            </p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="py-16 text-center">
            <p className="text-sm text-red-600">
              {error}
            </p>
          </div>
        )}

        {/* Empty */}
        {!loading &&
          !error &&
          logs.length === 0 && (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-gray-700">
                No audit logs found
              </p>

              <p className="mt-1 text-sm text-gray-400">
                Try changing your search.
              </p>
            </div>
          )}

        {/* Table */}
        {!loading &&
          !error &&
          logs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/80 text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-5 py-3 font-medium">
                      Date & Time
                    </th>

                    <th className="px-5 py-3 font-medium">
                      Activity
                    </th>

                    <th className="px-5 py-3 font-medium">
                      Performed By
                    </th>

                    <th className="px-5 py-3 font-medium">
                      Module
                    </th>

                    <th className="px-5 py-3 font-medium">
                      Target
                    </th>

                    <th className="px-5 py-3 font-medium">
                      IP Address
                    </th>

                    <th className="px-5 py-3 text-right font-medium">
                      Details
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {logs.map((log) => {
                    const target = getTarget(log);

                    return (
                      <tr
                        key={log.platform_audit_log_id || log.id}
                        className="border-b border-gray-100 transition last:border-0 hover:bg-gray-50"
                      >
                        {/* Date */}
                        <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                          {formatDate(
                            log.createdAt ||
                              log.created_at
                          )}
                        </td>

                        {/* Activity */}
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${getActionStyle(
                                log.category
                              )}`}
                            >
                              {log.category ||
                                'ACTIVITY'}
                            </span>
                          </div>

                          <p className="mt-1 font-medium text-gray-900">
                            {formatAction(log)}
                          </p>
                        </td>

                        {/* Performed By */}
                        <td className="px-5 py-4">
                          <p className="font-medium text-gray-900">
                            {getPerformedBy(log)}
                          </p>

                          {getPerformedByEmail(
                            log
                          ) && (
                            <p className="mt-0.5 text-xs text-gray-500">
                              {getPerformedByEmail(
                                log
                              )}
                            </p>
                          )}

                          {!log.performedBy?.name &&
                            log.platform_user_id && (
                              <p className="mt-0.5 max-w-[150px] truncate text-xs text-gray-400">
                                {log.platform_user_id}
                              </p>
                            )}
                        </td>

                        {/* Module */}
                        <td className="px-5 py-4 text-sm text-gray-700">
                          {formatModule(log.module)}
                        </td>

                        {/* Target */}
                        <td className="px-5 py-4">
                          <p className="font-medium text-gray-900">
                            {getTargetName(log)}
                          </p>

                          {target?.email ? (
                            <p className="mt-0.5 text-xs text-gray-500">
                              {target.email}
                            </p>
                          ) : log.entity_id ? (
                            <p className="mt-0.5 max-w-[150px] truncate text-xs text-gray-400">
                              {log.entity_id}
                            </p>
                          ) : null}
                        </td>

                        {/* IP */}
                        <td className="px-5 py-4 text-sm text-gray-500">
                          {log.ipAddress ||
                            log.ip_address ||
                            '—'}
                        </td>

                        {/* Details */}
                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedLog(log)
                            }
                            className="font-medium text-blue-600 transition hover:text-blue-800 hover:underline"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Reusable Pagination */}
              <Pagination
                page={currentPage}
                totalPages={pagination.totalPages || 1}
                totalItems={pagination.total}
                limit={pageSize}
                onPageChange={(page) => setCurrentPage(page)}
                onLimitChange={(newLimit) => {
                  setPageSize(newLimit);
                  setCurrentPage(1);
                }}
              />
            </div>
          )}
      </div>

      {/* Details Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedLog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-log-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            {/* Modal header */}
            <div className="flex items-start justify-between border-b border-gray-100 px-6 py-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                  Audit Event
                </p>

                <h2
                  id="audit-log-title"
                  className="mt-1 text-xl font-semibold text-gray-900"
                >
                  {formatAction(selectedLog)}
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  {formatModule(
                    selectedLog.module
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSelectedLog(null)
                }
                className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                aria-label="Close details"
              >
                ✕
              </button>
            </div>

            {/* Modal body */}
            <div className="space-y-6 p-6">
              {/* Performed By */}
              <section>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Performed By
                </h3>

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="font-medium text-gray-900">
                    {getPerformedBy(
                      selectedLog
                    )}
                  </p>

                  {getPerformedByEmail(
                    selectedLog
                  ) && (
                    <p className="mt-1 text-sm text-gray-500">
                      {getPerformedByEmail(
                        selectedLog
                      )}
                    </p>
                  )}
                </div>
              </section>

              {/* Target */}
              <section>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Target
                </h3>

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="font-medium text-gray-900">
                    {getTargetName(
                      selectedLog
                    )}
                  </p>

                  {getTargetSecondary(
                    selectedLog
                  ) && (
                    <p className="mt-1 text-sm text-gray-500">
                      {getTargetSecondary(
                        selectedLog
                      )}
                    </p>
                  )}
                </div>
              </section>

              {/* Activity information */}
              <section>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Activity Information
                </h3>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-gray-100 p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-gray-400">
                      Action
                    </p>
                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {selectedLog.action ||
                        '—'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Module
                    </p>
                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {formatModule(
                        selectedLog.module
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Date & Time
                    </p>
                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {formatDate(
                        selectedLog.createdAt ||
                          selectedLog.created_at
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      IP Address
                    </p>
                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {selectedLog.ipAddress ||
                        selectedLog.ip_address ||
                        '—'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Changes */}
              <section>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Changes
                </h3>

                {buildChanges(
                  selectedLog
                ).length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-gray-100">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50">
                          <th className="px-4 py-3 text-left font-medium text-gray-500">
                            Field
                          </th>

                          <th className="px-4 py-3 text-left font-medium text-gray-500">
                            Previous
                          </th>

                          <th className="px-4 py-3 text-left font-medium text-gray-500">
                            New
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {buildChanges(
                          selectedLog
                        ).map((change) => (
                          <tr
                            key={change.key}
                            className="border-b border-gray-100 last:border-0"
                          >
                            <td className="px-4 py-3 font-medium text-gray-700">
                              {prettyKey(
                                change.key
                              )}
                            </td>

                            <td className="px-4 py-3 text-gray-500">
                              {renderChangeValue(
                                change.oldValue
                              )}
                            </td>

                            <td className="px-4 py-3 text-gray-900">
                              {renderChangeValue(
                                change.newValue
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">
                    No field-level changes available.
                  </div>
                )}
              </section>

              {/* Technical details */}
              <details className="rounded-xl border border-gray-100">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-gray-700">
                  Technical details
                </summary>

                <div className="space-y-4 border-t border-gray-100 p-4">
                  <div>
                    <p className="text-xs text-gray-400">
                      Event ID
                    </p>

                    <p className="mt-1 break-all font-mono text-xs text-gray-600">
                      {selectedLog.platform_audit_log_id ||
                        selectedLog.id ||
                        '—'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Entity ID
                    </p>

                    <p className="mt-1 break-all font-mono text-xs text-gray-600">
                      {selectedLog.entity_id ||
                        '—'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Platform User ID
                    </p>

                    <p className="mt-1 break-all font-mono text-xs text-gray-600">
                      {selectedLog.platform_user_id ||
                        '—'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      User Agent
                    </p>

                    <p className="mt-1 break-words text-xs text-gray-600">
                      {selectedLog.userAgent ||
                        selectedLog.user_agent ||
                        '—'}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Raw New Data
                    </p>

                    <pre className="mt-1 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
                      {JSON.stringify(
                        selectedLog.newData ??
                          selectedLog.new_data ??
                          null,
                        null,
                        2
                      )}
                    </pre>
                  </div>
                </div>
              </details>
            </div>

            {/* Modal footer */}
            <div className="flex justify-end border-t border-gray-100 px-6 py-4">
              <button
                type="button"
                onClick={() =>
                  setSelectedLog(null)
                }
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}