/**
 * frontend/src/features/sms/pages/SmsMessagesPage.jsx
 *
 * Communication -> SMS:
 * - Tab 1: Messages (every SMS sent from this workspace with delivery status)
 * - Tab 2: Message Templates (Client Admin manages workspace SMS templates)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageSquareText, AlertCircle, RefreshCw, Search, FileText, Users } from 'lucide-react';
import { useSmsStore } from '../store/useSmsStore';
import { subscribeSmsStatus } from '../../../realtime/socketClient';
import { useAuth } from '../../../hooks/useAuth';
import Pagination from '../../../components/ui/Pagination';
import { MessageStatusPill, MESSAGE_STATUS, formatDateTime } from '../components/SmsStatus';
import SmsTemplateManager from '../components/SmsTemplateManager';
import '../sms.css';

export default function SmsMessagesPage() {
  const { panel } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'messages';

  const {
    status,
    fetchStatus,
    messages,
    pagination,
    isLoadingMessages,
    fetchMessages,
    applyStatusUpdate,
    managedTemplates,
    variableSources,
    isLoadingManagedTemplates,
    busyTemplateId,
    fetchManagedTemplates,
    addManagedTemplate,
    updateManagedTemplate,
    removeManagedTemplate,
    error,
  } = useSmsStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const query = useMemo(() => ({
    search: search.trim() || undefined,
    status: statusFilter || undefined,
    page,
    limit,
  }), [search, statusFilter, page, limit]);

  useEffect(() => {
    fetchStatus({ force: true });
  }, [fetchStatus]);

  useEffect(() => {
    if (activeTab === 'messages') {
      const timer = setTimeout(() => fetchMessages(query), query.search ? 300 : 0);
      return () => clearTimeout(timer);
    }
  }, [activeTab, query, fetchMessages]);

  useEffect(() => {
    if (activeTab === 'templates') {
      fetchManagedTemplates();
    }
  }, [activeTab, fetchManagedTemplates]);

  useEffect(() => subscribeSmsStatus(applyStatusUpdate), [applyStatusUpdate]);

  const isAdmin = panel === 'client_admin';

  const setTab = (tab) => {
    setSearchParams({ tab });
  };

  return (
    <main className="sms-page">
      <section className="sms-page-head">
        <div>
          <span className="eyebrow">COMMUNICATION</span>
          <h1>SMS</h1>
          <p>
            {activeTab === 'templates'
              ? 'Create, edit and manage message templates your team can send to leads.'
              : 'Text messages sent to your leads and whether they were delivered.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {activeTab === 'messages' && (
            <>
              {status?.canSend && (
                <Link to="/module/leads" className="sms-btn sms-btn-primary" style={{ textDecoration: 'none' }}>
                  <Users size={14} /> Send Bulk SMS to Leads
                </Link>
              )}
              <button type="button" className="sms-btn sms-btn-light" onClick={() => fetchMessages(query)}>
                <RefreshCw size={14} /> Refresh
              </button>
            </>
          )}
          {activeTab === 'templates' && (
            <button type="button" className="sms-btn sms-btn-light" onClick={() => fetchManagedTemplates()}>
              <RefreshCw size={14} /> Refresh
            </button>
          )}
        </div>
      </section>

      {/* Tabs */}
      <div className="sms-tabs">
        <button
          type="button"
          className={activeTab === 'messages' ? 'active' : ''}
          onClick={() => setTab('messages')}
        >
          <MessageSquareText size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
          Messages
        </button>
        {isAdmin && (
          <button
            type="button"
            className={activeTab === 'templates' ? 'active' : ''}
            onClick={() => setTab('templates')}
          >
            <FileText size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            Message Templates {managedTemplates.length > 0 ? `(${managedTemplates.length})` : ''}
          </button>
        )}
      </div>

      {status && !status.canSend && activeTab === 'messages' && (
        <div className="sms-notice tone-amber">
          <AlertCircle size={16} />
          <span>
            {status.enabled ? status.message : 'SMS is not included for your company. Please contact your service provider.'}
            {isAdmin && status.canActivate && <> <Link to="/module/settings/integrations">Turn on SMS in Integrations</Link>.</>}
          </span>
        </div>
      )}

      {status?.canSend && activeTab === 'messages' && (
        <div className="sms-notice tone-blue">
          <MessageSquareText size={16} />
          <span>
            To send a message, open a lead, go to the <b>SMS</b> tab and select <b>Send SMS</b>.
            {isAdmin && <> You can customize templates in the <button type="button" onClick={() => setTab('templates')} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', fontWeight: 700, cursor: 'pointer' }}>Message Templates</button> tab.</>}
          </span>
        </div>
      )}

      {/* Tab: Templates */}
      {activeTab === 'templates' && isAdmin && (
        <section className="card" style={{ padding: 20 }}>
          {isLoadingManagedTemplates && managedTemplates.length === 0 ? (
            <div className="sms-empty">Loading message templates…</div>
          ) : (
            <SmsTemplateManager
              templates={managedTemplates}
              variableSources={variableSources}
              busyTemplateId={busyTemplateId}
              onAddTemplate={addManagedTemplate}
              onUpdateTemplate={updateManagedTemplate}
              onRemoveTemplate={removeManagedTemplate}
              isTenantView={true}
            />
          )}
        </section>
      )}

      {/* Tab: Messages */}
      {activeTab === 'messages' && (
        <section className="card" style={{ display: 'grid', gap: 14 }}>
          <div className="sms-filters">
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 280 }}>
              <Search size={15} style={{ position: 'absolute', left: 11, top: 12, color: '#94a3b8' }} />
              <input
                className="sms-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search lead, number or text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <select
              className="sms-select"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="">All statuses</option>
              {Object.entries(MESSAGE_STATUS).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </select>
          </div>

          {error ? (
            <div className="sms-notice tone-red"><AlertCircle size={16} /><span>{error}</span></div>
          ) : isLoadingMessages && !messages.length ? (
            <div className="sms-empty">Loading messages…</div>
          ) : messages.length === 0 ? (
            <div className="sms-empty">
              <MessageSquareText size={30} />
              <strong>No messages found</strong>
              <span>{search || statusFilter ? 'Try a different search or status.' : 'Messages sent to leads will appear here.'}</span>
            </div>
          ) : (
            <div className="sms-table-wrap">
              <table className="sms-table">
                <thead>
                  <tr><th>Lead</th><th>Message</th><th>Status</th><th>Sent by</th><th>Sent</th></tr>
                </thead>
                <tbody>
                  {messages.map((message) => (
                    <tr key={message.message_id}>
                      <td>
                        {message.lead_id
                          ? <Link to={`/module/leads/${message.lead_id}/timeline`}>{message.lead_name || 'Lead'}</Link>
                          : <span>Test message</span>}
                        <small>+{message.recipient}</small>
                      </td>
                      <td className="text">{message.body}</td>
                      <td>
                        <MessageStatusPill status={message.status} />
                        {message.error_message && ['failed', 'rejected'].includes(message.status) && (
                          <small style={{ color: '#b42318' }}>{message.error_message}</small>
                        )}
                      </td>
                      <td>{message.sent_by_name || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(message.sent_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pagination && pagination.total > 0 && (
            <Pagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={(value) => { setLimit(value); setPage(1); }}
              isLoading={isLoadingMessages}
            />
          )}
        </section>
      )}
    </main>
  );
}
