import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarDays,
  ChevronRight,
  Globe,
  ListTree,
  PencilLine,
  PlusCircle,
  RefreshCw,
  Rows3,
  ScrollText,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';
import Pagination from '../components/ui/Pagination';
import PageHeader from '../components/ui/PageHeader';
import SegmentedTabs from '../components/ui/SegmentedTabs';
import StatusChip from '../components/ui/StatusChip';
import UiEmpty from '../components/ui/UiEmpty';
import Modal from '../components/ui/Modal';
import Avatar from '../components/ui/Avatar';
import './audit-logs.css';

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

const CATEGORY_META = {
  CREATE: { label: 'Create', tone: 'ok', icon: PlusCircle },
  UPDATE: { label: 'Update', tone: 'info', icon: PencilLine },
  DELETE: { label: 'Delete', tone: 'bad', icon: Trash2 },
  SECURITY: { label: 'Security', tone: 'violet', icon: ShieldAlert },
};
const categoryMeta = (category) => CATEGORY_META[category] || { label: formatModule(category) === '—' ? 'Activity' : formatModule(category), tone: 'muted', icon: Activity };

const dayKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'unknown' : date.toDateString();
};

const dayLabel = (key) => {
  if (key === 'unknown') return 'Undated';
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (key === today.toDateString()) return 'Today';
  if (key === yesterday.toDateString()) return 'Yesterday';
  return new Date(key).toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
};

const timeOnly = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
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
  const [category, setCategory] = useState('all');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [view, setView] = useState('stream');
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [currentPage, pageSize, search, reloadKey]);

  // Search is applied by the API; category and module refine the loaded page.
  const visibleLogs = useMemo(
    () => logs.filter((log) => (category === 'all' || log.category === category) && (moduleFilter === 'all' || log.module === moduleFilter)),
    [logs, category, moduleFilter]
  );

  const categoryCounts = useMemo(
    () => logs.reduce((acc, log) => ({ ...acc, [log.category || 'OTHER']: (acc[log.category || 'OTHER'] || 0) + 1 }), {}),
    [logs]
  );
  const modules = useMemo(() => Array.from(new Set(logs.map((log) => log.module).filter(Boolean))).sort(), [logs]);

  const groups = useMemo(() => {
    const map = new Map();
    visibleLogs.forEach((log) => {
      const key = dayKey(log.createdAt || log.created_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(log);
    });
    return Array.from(map.entries());
  }, [visibleLogs]);

  const activeFilters = [
    search.trim() && { key: 'search', label: `“${search.trim()}”`, clear: () => setSearch('') },
    category !== 'all' && { key: 'category', label: categoryMeta(category).label, clear: () => setCategory('all') },
    moduleFilter !== 'all' && { key: 'module', label: formatModule(moduleFilter), clear: () => setModuleFilter('all') },
  ].filter(Boolean);

  const clearAll = () => {
    setSearch('');
    setCategory('all');
    setModuleFilter('all');
  };

  const securityCount = categoryCounts.SECURITY || 0;
  const changes = selectedLog ? buildChanges(selectedLog) : [];
  const selectedMeta = selectedLog ? categoryMeta(selectedLog.category) : null;

  return (
    <div className="ui-page al-page">
      <PageHeader
        icon={ScrollText}
        crumbs={['Platform', 'Audit logs']}
        title="Audit logs"
        subtitle="Review important activity performed across the platform."
        actions={(
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        )}
      />

      {/* Advanced filters */}
      <section className="ui-card al-filters" aria-label="Filters">
        <div className="al-filters-row">
          <div className="ui-search al-search">
            <Search size={15} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search action, user, module, target, or IP..."
              aria-label="Search audit logs"
            />
          </div>
          <select className="ui-select al-module" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} aria-label="Module">
            <option value="all">All modules</option>
            {modules.map((m) => <option key={m} value={m}>{formatModule(m)}</option>)}
          </select>
          <SegmentedTabs
            size="sm"
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'stream', label: 'Stream', icon: ListTree },
              { value: 'table', label: 'Table', icon: Rows3 },
            ]}
          />
        </div>

        <div className="al-cats" role="group" aria-label="Category">
          <button type="button" className={`al-cat ${category === 'all' ? 'is-on' : ''}`} onClick={() => setCategory('all')} aria-pressed={category === 'all'}>
            <Activity size={14} /> All <b>{logs.length}</b>
          </button>
          {Object.entries(CATEGORY_META).map(([key, meta]) => (
            <button
              type="button"
              key={key}
              className={`al-cat al-tone--${meta.tone} ${category === key ? 'is-on' : ''}`}
              onClick={() => setCategory(category === key ? 'all' : key)}
              aria-pressed={category === key}
            >
              <meta.icon size={14} /> {meta.label} <b>{categoryCounts[key] || 0}</b>
            </button>
          ))}
          <span className="al-total">
            {securityCount > 0 && <span className="al-sec-flag"><ShieldAlert size={13} /> {securityCount} security events on this page</span>}
            <b>{pagination.total ?? logs.length}</b> records
          </span>
        </div>

        {activeFilters.length > 0 && (
          <div className="al-active">
            <span>Active filters ({activeFilters.length})</span>
            {activeFilters.map((f) => (
              <button type="button" key={f.key} className="al-active-chip" onClick={f.clear} aria-label={`Remove filter ${f.label}`}>
                {f.label} <X size={12} />
              </button>
            ))}
            <button type="button" className="al-clear" onClick={clearAll}>Clear all</button>
          </div>
        )}
      </section>

      <section className="ui-card ui-card--flush al-body">
        {loading && (
          <div className="al-skeleton" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => <span key={i} />)}
          </div>
        )}

        {!loading && error && (
          <div className="al-error" role="alert">
            <AlertTriangle size={18} />
            <span>{error}</span>
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setReloadKey((k) => k + 1)}>Try again</button>
          </div>
        )}

        {!loading && !error && visibleLogs.length === 0 && (
          <UiEmpty
            icon={ScrollText}
            title="No audit logs found"
            text={logs.length ? 'No events on this page match the selected filters.' : 'Try changing your search.'}
            action={activeFilters.length ? <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={clearAll}>Clear filters</button> : null}
          />
        )}

        {!loading && !error && visibleLogs.length > 0 && view === 'stream' && (
          <div className="al-stream">
            {groups.map(([key, items]) => (
              <div key={key} className="al-day">
                <h3 className="al-day-head">
                  <CalendarDays size={14} />
                  {dayLabel(key)}
                  <small>{items.length} events</small>
                </h3>
                <ol>
                  {items.map((log) => {
                    const meta = categoryMeta(log.category);
                    const target = getTarget(log);
                    return (
                      <li key={log.platform_audit_log_id || log.id} className={`al-event al-tone--${meta.tone}`}>
                        <time>{timeOnly(log.createdAt || log.created_at)}</time>
                        <span className="al-node" aria-hidden="true"><meta.icon size={14} /></span>
                        <button type="button" className="al-event-card" onClick={() => setSelectedLog(log)}>
                          <span className="al-event-main">
                            <b>{formatAction(log)}</b>
                            <span className="al-event-line">
                              <Avatar name={getPerformedBy(log)} />
                              <span><em>{getPerformedBy(log)}</em> on <em>{getTargetName(log)}</em>{target?.email ? ` · ${target.email}` : ''}</span>
                            </span>
                          </span>
                          <span className="al-event-meta">
                            <span className="al-module">{formatModule(log.module)}</span>
                            <span className="al-ip"><Globe size={12} /> {log.ipAddress || log.ip_address || '—'}</span>
                            <ChevronRight size={16} className="al-chev" />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        )}

        {!loading && !error && visibleLogs.length > 0 && view === 'table' && (
          <div className="al-table-wrap">
            <table className="ui-table al-table">
              <thead>
                <tr>
                  <th>Date & time</th>
                  <th>Activity</th>
                  <th>Performed by</th>
                  <th>Module</th>
                  <th>Target</th>
                  <th>IP address</th>
                  <th className="al-right">Details</th>
                </tr>
              </thead>
              <tbody>
                {visibleLogs.map((log) => {
                  const meta = categoryMeta(log.category);
                  const target = getTarget(log);
                  return (
                    <tr key={log.platform_audit_log_id || log.id}>
                      <td className="al-nowrap">{formatDate(log.createdAt || log.created_at)}</td>
                      <td>
                        <StatusChip tone={meta.tone === 'violet' ? 'accent' : meta.tone} label={log.category || 'ACTIVITY'} dot={false} />
                        <div className="al-cell-main">{formatAction(log)}</div>
                      </td>
                      <td>
                        <div className="al-cell-main">{getPerformedBy(log)}</div>
                        {getPerformedByEmail(log) && <div className="al-cell-sub">{getPerformedByEmail(log)}</div>}
                        {!log.performedBy?.name && log.platform_user_id && <div className="al-cell-sub al-trunc">{log.platform_user_id}</div>}
                      </td>
                      <td>{formatModule(log.module)}</td>
                      <td>
                        <div className="al-cell-main">{getTargetName(log)}</div>
                        {target?.email ? (
                          <div className="al-cell-sub">{target.email}</div>
                        ) : log.entity_id ? (
                          <div className="al-cell-sub al-trunc">{log.entity_id}</div>
                        ) : null}
                      </td>
                      <td className="al-mono">{log.ipAddress || log.ip_address || '—'}</td>
                      <td className="al-right">
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setSelectedLog(log)}>
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && logs.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={pagination.totalPages || 1}
            totalItems={pagination.total}
            limit={pageSize}
            onPageChange={(page) => setCurrentPage(page)}
            onLimitChange={(newLimit) => {
              setPageSize(newLimit);
              setCurrentPage(1);
            }}
          />
        )}
      </section>

      {/* Details drawer */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        drawer
        size="lg"
        title={selectedLog ? formatAction(selectedLog) : ''}
        subtitle={selectedLog ? `${formatModule(selectedLog.module)} · ${formatDate(selectedLog.createdAt || selectedLog.created_at)}` : ''}
        footer={<button type="button" className="ui-btn ui-btn--secondary" onClick={() => setSelectedLog(null)}>Close</button>}
      >
        {selectedLog && (
          <div className="al-detail">
            <div className={`al-detail-banner al-tone--${selectedMeta.tone}`}>
              <span className="al-node"><selectedMeta.icon size={16} /></span>
              <div>
                <small>Audit event</small>
                <b>{selectedLog.action || '—'}</b>
              </div>
              <StatusChip tone={selectedMeta.tone === 'violet' ? 'accent' : selectedMeta.tone} label={selectedMeta.label} />
            </div>

            <div className="al-parties">
              <div>
                <small>Performed by</small>
                <div className="al-party">
                  <Avatar name={getPerformedBy(selectedLog)} />
                  <span>
                    <b>{getPerformedBy(selectedLog)}</b>
                    {getPerformedByEmail(selectedLog) && <em>{getPerformedByEmail(selectedLog)}</em>}
                  </span>
                </div>
              </div>
              <ArrowRight size={16} className="al-parties-arrow" aria-hidden="true" />
              <div>
                <small>Target</small>
                <div className="al-party">
                  <span className="al-target-icon"><Box size={15} /></span>
                  <span>
                    <b>{getTargetName(selectedLog)}</b>
                    {getTargetSecondary(selectedLog) && <em>{getTargetSecondary(selectedLog)}</em>}
                  </span>
                </div>
              </div>
            </div>

            <dl className="al-facts">
              <div><dt>Action</dt><dd>{selectedLog.action || '—'}</dd></div>
              <div><dt>Module</dt><dd>{formatModule(selectedLog.module)}</dd></div>
              <div><dt>Date & time</dt><dd>{formatDate(selectedLog.createdAt || selectedLog.created_at)}</dd></div>
              <div><dt>IP address</dt><dd>{selectedLog.ipAddress || selectedLog.ip_address || '—'}</dd></div>
            </dl>

            <section>
              <h3 className="al-detail-h">Changes</h3>
              {changes.length > 0 ? (
                <div className="al-diff">
                  {changes.map((change) => {
                    const same = renderChangeValue(change.oldValue) === renderChangeValue(change.newValue);
                    return (
                      <div key={change.key} className={`al-diff-row ${same ? 'is-same' : ''}`}>
                        <span className="al-diff-key">{prettyKey(change.key)}</span>
                        <span className={`al-diff-old ${change.oldValue == null ? 'is-empty' : ''}`}>{renderChangeValue(change.oldValue)}</span>
                        <ArrowRight size={13} aria-hidden="true" />
                        <span className={`al-diff-new ${change.newValue == null ? 'is-empty' : ''}`}>{renderChangeValue(change.newValue)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="al-none">No field-level changes available.</p>
              )}
            </section>

            <details className="al-tech">
              <summary>Technical details</summary>
              <dl>
                <div><dt>Event ID</dt><dd>{selectedLog.platform_audit_log_id || selectedLog.id || '—'}</dd></div>
                <div><dt>Entity ID</dt><dd>{selectedLog.entity_id || '—'}</dd></div>
                <div><dt>Platform user ID</dt><dd>{selectedLog.platform_user_id || '—'}</dd></div>
                <div><dt>User agent</dt><dd>{selectedLog.userAgent || selectedLog.user_agent || '—'}</dd></div>
              </dl>
              <small>Raw new data</small>
              <pre>{JSON.stringify(selectedLog.newData ?? selectedLog.new_data ?? null, null, 2)}</pre>
            </details>
          </div>
        )}
      </Modal>
    </div>
  );
}
