import React, { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Receipt, Download, RotateCw, Send, Search, AlertTriangle, Wallet, Info } from 'lucide-react';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import StatusChip from '../../../components/ui/StatusChip';
import UiEmpty from '../../../components/ui/UiEmpty';
import { INVOICES, money, shortDate, daysFromNow } from './subscriptionSamples';
import './subscriptions.css';

const STATUS_ORDER = [
  { key: 'paid', label: 'Paid', tone: 'ok' },
  { key: 'pending', label: 'Pending', tone: 'warn' },
  { key: 'overdue', label: 'Overdue', tone: 'bad' },
  { key: 'failed', label: 'Failed', tone: 'bad' },
  { key: 'refunded', label: 'Refunded', tone: 'muted' },
];
const TONE = Object.fromEntries(STATUS_ORDER.map((s) => [s.key, s.tone]));

const preview = (what) => toast.info(`Preview only: ${what} needs the billing API, which is not connected yet.`);

const PaymentsBilling = () => {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');

  const byStatus = useMemo(
    () => STATUS_ORDER.map((s) => {
      const list = INVOICES.filter((i) => i.status === s.key);
      return { ...s, count: list.length, amount: list.reduce((t, i) => t + i.amount, 0) };
    }),
    []
  );
  const grand = byStatus.reduce((t, s) => t + s.amount, 0) || 1;
  const amountOf = (key) => byStatus.find((s) => s.key === key)?.amount || 0;

  const attention = INVOICES.filter((i) => i.status === 'overdue' || i.status === 'failed');
  const methods = Object.entries(
    INVOICES.reduce((acc, i) => {
      const kind = i.method.startsWith('Card') ? 'Card' : i.method;
      acc[kind] = (acc[kind] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  const rows = INVOICES.filter((i) => {
    if (status !== 'all' && i.status !== status) return false;
    const q = query.trim().toLowerCase();
    return !q || `${i.id} ${i.client} ${i.method}`.toLowerCase().includes(q);
  });

  return (
    <div className="ui-page sb-page">
      <PageHeader
        variant="split"
        icon={Receipt}
        crumbs={['Platform', 'Subscriptions', 'Payments & billing']}
        title="Payments & billing"
        subtitle="Invoices, collections and failed payments across all clients."
        context={(
          <div className="pb-context">
            <div><span>Collected</span><b className="is-ok">{money(amountOf('paid'))}</b></div>
            <div><span>Outstanding</span><b>{money(amountOf('pending'))}</b></div>
            <div><span>At risk</span><b className="is-bad">{money(amountOf('overdue') + amountOf('failed'))}</b></div>
          </div>
        )}
      />

      <p className="sb-sample"><Info size={14} /> Showing sample invoices. Actions are previews until the billing API is connected.</p>

      <section className="ui-card pb-flow" aria-label="Invoice value by status">
        <div className="pb-flow-bar">
          {byStatus.filter((s) => s.amount > 0).map((s) => (
            <button
              type="button"
              key={s.key}
              className={`pb-flow-seg pb-tone--${s.tone} ${status === s.key ? 'is-on' : ''}`}
              style={{ flexGrow: s.amount / grand }}
              onClick={() => setStatus(status === s.key ? 'all' : s.key)}
              title={`${s.label}: ${money(s.amount)}`}
              aria-label={`Filter ${s.label}, ${money(s.amount)}`}
            />
          ))}
        </div>
        <ul className="pb-flow-legend">
          {byStatus.map((s) => (
            <li key={s.key}>
              <i className={`pb-tone--${s.tone}`} />
              <span>{s.label}</span>
              <b>{money(s.amount)}</b>
              <small>{s.count} inv.</small>
            </li>
          ))}
        </ul>
      </section>

      <div className="sb-layout">
        <section className="ui-card ui-card--flush">
          <div className="sb-toolbar">
            <div className="ui-search">
              <Search size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoice, client or method…" aria-label="Search invoices" />
            </div>
            <SegmentedTabs
              size="sm"
              label="Invoice status"
              value={status}
              onChange={setStatus}
              options={[{ value: 'all', label: 'All', count: INVOICES.length }, ...byStatus.filter((s) => s.count).map((s) => ({ value: s.key, label: s.label, count: s.count }))]}
            />
          </div>
          {rows.length ? (
            <ul className="pb-ledger">
              {rows.map((inv) => {
                const issued = new Date(inv.issued_at);
                return (
                  <li key={inv.id}>
                    <span className="pb-date">
                      <b>{issued.getDate()}</b>
                      <small>{issued.toLocaleDateString(undefined, { month: 'short' })}</small>
                    </span>
                    <div className="pb-main">
                      <b>{inv.client}</b>
                      <small>{inv.id} · {inv.method} · due {shortDate(inv.due_at)}</small>
                    </div>
                    <StatusChip status={inv.status} tone={TONE[inv.status]} />
                    <strong className="pb-amount">{money(inv.amount)}</strong>
                    <div className="pb-actions">
                      {inv.status === 'failed' && (
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => preview('retrying a charge')}><RotateCw size={14} /> Retry</button>
                      )}
                      {inv.status === 'overdue' && (
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => preview('sending a reminder')}><Send size={14} /> Remind</button>
                      )}
                      <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon" aria-label={`Download ${inv.id}`} title="Download PDF" onClick={() => preview('downloading invoices')}>
                        <Download size={15} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <UiEmpty icon={Receipt} title="No invoices match" text="Try a different search or status." />
          )}
        </section>

        <aside className="pb-side">
          <section className="ui-card pb-attention">
            <header className="ui-card-head">
              <div>
                <h3><AlertTriangle size={16} /> Needs attention</h3>
                <p>{attention.length} invoices at risk</p>
              </div>
            </header>
            {attention.length ? attention.map((inv) => {
              const late = Math.abs(daysFromNow(inv.due_at));
              return (
                <article key={inv.id}>
                  <div>
                    <b>{inv.client}</b>
                    <small>{inv.status === 'failed' ? 'Card payment failed' : `${late} days overdue`}</small>
                  </div>
                  <strong>{money(inv.amount)}</strong>
                </article>
              );
            }) : <UiEmpty icon={AlertTriangle} title="All clear" />}
          </section>

          <section className="ui-card pb-methods">
            <header className="ui-card-head">
              <div>
                <h3><Wallet size={16} /> Payment methods</h3>
                <p>Share of invoices</p>
              </div>
            </header>
            {methods.map(([name, count]) => (
              <div key={name} className="pb-method">
                <span>{name}</span>
                <div className="ui-progress"><span style={{ width: `${(count / INVOICES.length) * 100}%` }} /></div>
                <b>{Math.round((count / INVOICES.length) * 100)}%</b>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default PaymentsBilling;
