/**
 * frontend/src/features/sms/pages/SmsMessagesPage.jsx
 *
 * Communication -> SMS:
 * - Tab 1: Messages (every SMS sent from this workspace with delivery status)
 * - Tab 2: Message Templates (Client Admin manages workspace SMS templates)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageSquareText, AlertCircle, RefreshCw, Search, FileText, Users, Send, Loader2 } from 'lucide-react';
import { useSmsStore } from '../store/useSmsStore';
import { subscribeSmsStatus } from '../../../realtime/socketClient';
import { useAuth } from '../../../hooks/useAuth';
import Pagination from '../../../components/ui/Pagination';
import { MessageStatusPill, MESSAGE_STATUS, formatDateTime } from '../components/SmsStatus';
import SmsTemplateManager from '../components/SmsTemplateManager';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { Avatar } from '../../../components/ui/Avatar';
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

  const statusKeys = Object.keys(MESSAGE_STATUS);
  const mix = useMemo(() => {
    const groups = { delivered: 0, pending: 0, failed: 0, other: 0 };
    messages.forEach((m) => {
      if (m.status === 'delivered') groups.delivered += 1;
      else if (['queued', 'sent'].includes(m.status)) groups.pending += 1;
      else if (['failed', 'rejected'].includes(m.status)) groups.failed += 1;
      else groups.other += 1;
    });
    return groups;
  }, [messages]);
  const shown = messages.length || 1;
  const bar = (n) => `${(n / shown) * 100}%`;

  return (
    <div className="ui-page smx-page">
      <PageHeader
        crumbs={['Communication', 'SMS']}
        title="SMS"
        subtitle={activeTab === 'templates'
          ? 'Create, edit and manage message templates your team can send to leads.'
          : 'Text messages sent to your leads and whether they were delivered.'}
        icon={MessageSquareText}
        actions={<>
          {isAdmin && <SegmentedTabs label="SMS sections" value={activeTab} onChange={setTab} options={[{ value: 'messages', label: 'Messages', icon: MessageSquareText }, { value: 'templates', label: 'Message Templates', icon: FileText, count: managedTemplates.length || undefined }]} />}
          {activeTab === 'messages' && status?.canSend && <Link to="/module/leads" className="ui-btn ui-btn--primary"><Users size={14} /> Send Bulk SMS to Leads</Link>}
          <button type="button" className="ui-btn ui-btn--secondary ui-btn--icon" aria-label="Refresh" title="Refresh" onClick={() => (activeTab === 'templates' ? fetchManagedTemplates() : fetchMessages(query))}><RefreshCw size={15} /></button>
        </>}
      />

      {status && !status.canSend && activeTab === 'messages' && (
        <div className="sms-notice tone-amber">
          <AlertCircle size={16} />
          <span>
            {status.enabled ? status.message : 'SMS is not included for your company. Please contact your service provider.'}
            {isAdmin && status.canActivate && <> <Link to="/module/settings/integrations">Turn on SMS in Integrations</Link>.</>}
          </span>
        </div>
      )}

      {activeTab === 'templates' && isAdmin && (
        <section className="ui-card smx-templates">
          {isLoadingManagedTemplates && managedTemplates.length === 0 ? (
            <div className="sms-empty"><Loader2 size={20} className="sms-spin" /> Loading message templates…</div>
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

      {activeTab === 'messages' && (
        <>
          <section className="smx-overview">
            <div className="ui-card smx-sender">
              <span className="smx-sender-icon"><Send size={18} /></span>
              <div>
                <small>Sending as</small>
                <b>{status?.senderId || (status?.canSend ? 'Your SMS sender' : 'Not available')}</b>
                <span>{status?.canSend ? <><span className="smx-live" /> Ready to send{status?.providerName ? ` · ${status.providerName}` : ''}</> : 'Sending is off'}</span>
              </div>
            </div>
            <div className="ui-card smx-mix" aria-label="Delivery mix for the messages shown">
              <div className="smx-mix-head"><b>Delivery on this page</b><small>{messages.length} message{messages.length === 1 ? '' : 's'}{pagination?.total ? ` of ${pagination.total}` : ''}</small></div>
              <div className="smx-bar" aria-hidden="true">
                <i className="is-ok" style={{ width: bar(mix.delivered) }} />
                <i className="is-info" style={{ width: bar(mix.pending) }} />
                <i className="is-bad" style={{ width: bar(mix.failed) }} />
                <i className="is-muted" style={{ width: bar(mix.other) }} />
              </div>
              <dl className="smx-legend">
                <div><dt><span className="is-ok" />Delivered</dt><dd>{mix.delivered}</dd></div>
                <div><dt><span className="is-info" />Sending / sent</dt><dd>{mix.pending}</dd></div>
                <div><dt><span className="is-bad" />Not delivered</dt><dd>{mix.failed}</dd></div>
                <div><dt><span className="is-muted" />No report</dt><dd>{mix.other}</dd></div>
              </dl>
            </div>
            {status?.canSend && (
              <div className="ui-card smx-howto">
                <MessageSquareText size={18} />
                <p>
                  To send a message, open a lead, go to the <b>SMS</b> tab and select <b>Send SMS</b>.
                  {isAdmin && <> You can customize templates in <button type="button" className="smx-link" onClick={() => setTab('templates')}>Message Templates</button>.</>}
                </p>
              </div>
            )}
          </section>

          <section className="ui-card ui-card--flush smx-log" aria-label="Messages">
            <div className="smx-toolbar">
              <div className="ui-search smx-search">
                <Search size={15} />
                <input
                  placeholder="Search lead, number or text"
                  aria-label="Search messages"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                />
              </div>
              <div className="smx-filters" role="group" aria-label="Filter by status">
                {['', ...statusKeys].map((key) => (
                  <button key={key || 'all'} type="button" className={`smx-filter ${statusFilter === key ? 'is-on' : ''}`} aria-pressed={statusFilter === key} onClick={() => { setStatusFilter(key); setPage(1); }}>
                    {key ? MESSAGE_STATUS[key].label : 'All statuses'}
                  </button>
                ))}
              </div>
            </div>

            {error ? (
              <div className="sms-notice tone-red smx-inset"><AlertCircle size={16} /><span>{error}</span></div>
            ) : isLoadingMessages && !messages.length ? (
              <div className="sms-empty"><Loader2 size={20} className="sms-spin" /> Loading messages…</div>
            ) : messages.length === 0 ? (
              <div className="sms-empty">
                <MessageSquareText size={30} />
                <strong>No messages found</strong>
                <span>{search || statusFilter ? 'Try a different search or status.' : 'Messages sent to leads will appear here.'}</span>
              </div>
            ) : (
              <ul className="smx-list">
                {messages.map((message) => (
                  <li key={message.message_id} className="smx-row">
                    <div className="smx-who">
                      <Avatar name={message.lead_name || 'Test'} />
                      <div>
                        {message.lead_id
                          ? <Link to={`/module/leads/${message.lead_id}/timeline`}>{message.lead_name || 'Lead'}</Link>
                          : <b>Test message</b>}
                        <small>+{message.recipient}</small>
                      </div>
                    </div>
                    <p className="smx-bubble">{message.body}</p>
                    <div className="smx-state">
                      <MessageStatusPill status={message.status} />
                      {message.error_message && ['failed', 'rejected'].includes(message.status) && (
                        <small className="smx-error">{message.error_message}</small>
                      )}
                    </div>
                    <div className="smx-meta">
                      <b>{message.sent_by_name || '—'}</b>
                      <time>{formatDateTime(message.sent_at)}</time>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {pagination && pagination.total > 0 && (
              <div className="smx-pages">
                <Pagination
                  currentPage={pagination.page}
                  totalPages={pagination.totalPages}
                  totalItems={pagination.total}
                  limit={limit}
                  onPageChange={setPage}
                  onLimitChange={(value) => { setLimit(value); setPage(1); }}
                  isLoading={isLoadingMessages}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
