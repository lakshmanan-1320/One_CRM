import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard, Plus, Receipt, Search, CalendarClock, Layers, Info } from 'lucide-react';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import StatusChip from '../../../components/ui/StatusChip';
import UiEmpty from '../../../components/ui/UiEmpty';
import Avatar from '../../../components/ui/Avatar';
import { PLANS, SUBSCRIPTIONS, planByCode, money, shortDate, daysFromNow } from './subscriptionSamples';
import './subscriptions.css';

const STATUS_TONE = { active: 'ok', trial: 'warn', past_due: 'bad', cancelled: 'muted' };

const SubscriptionManagement = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');

  const counts = useMemo(() => SUBSCRIPTIONS.reduce((acc, s) => ({ ...acc, [s.status]: (acc[s.status] || 0) + 1 }), {}), []);
  const totalMrr = SUBSCRIPTIONS.reduce((t, s) => t + s.mrr, 0);

  const tiers = PLANS.map((plan) => {
    const subs = SUBSCRIPTIONS.filter((s) => s.plan === plan.code && s.status !== 'cancelled');
    const mrr = subs.reduce((t, s) => t + s.mrr, 0);
    const seats = subs.reduce((t, s) => t + s.seats, 0);
    const used = subs.reduce((t, s) => t + s.used, 0);
    return { ...plan, count: subs.length, mrr, seats, used, share: totalMrr ? (mrr / totalMrr) * 100 : 0 };
  });

  const rows = SUBSCRIPTIONS.filter((s) => {
    if (status !== 'all' && s.status !== status) return false;
    const q = query.trim().toLowerCase();
    return !q || `${s.client} ${s.id} ${planByCode(s.plan).name}`.toLowerCase().includes(q);
  });

  const runway = SUBSCRIPTIONS
    .filter((s) => s.status !== 'cancelled')
    .map((s) => ({ ...s, inDays: daysFromNow(s.renews_at) }))
    .filter((s) => s.inDays <= 45)
    .sort((a, b) => a.inDays - b.inDays);

  return (
    <div className="ui-page sb-page">
      <PageHeader
        variant="banner"
        icon={CreditCard}
        crumbs={['Platform', 'Subscriptions', 'All']}
        title="All subscriptions"
        subtitle="Plans, seats and renewals across every client workspace."
        actions={(
          <>
            <button type="button" className="ui-btn sb-banner-link" onClick={() => navigate('/platform/subscriptions/billing')}>
              <Receipt size={15} /> Billing
            </button>
            <button type="button" className="ui-btn ui-btn--invert" onClick={() => navigate('/platform/subscriptions/create')}>
              <Plus size={15} /> New subscription
            </button>
          </>
        )}
      />

      <p className="sb-sample"><Info size={14} /> Showing sample data. The subscription API is not connected yet.</p>

      <section className="sb-tiers" aria-label="Plans">
        {tiers.map((tier) => (
          <article key={tier.code} className={`sb-tier ${tier.featured ? 'is-featured' : ''}`}>
            <header>
              <span className="sb-tier-icon"><Layers size={16} /></span>
              <div>
                <b>{tier.name}</b>
                <small>{money(tier.price)} / seat · month</small>
              </div>
              {tier.featured && <span className="sb-tier-flag">Most chosen</span>}
            </header>
            <div className="sb-tier-figures">
              <div><strong>{tier.count}</strong><span>Subscribers</span></div>
              <div><strong>{money(tier.mrr)}</strong><span>MRR</span></div>
            </div>
            <div className="sb-tier-meter">
              <div className="sb-tier-meter-label">
                <span>Seat use</span>
                <b>{tier.seats ? Math.round((tier.used / tier.seats) * 100) : 0}%</b>
              </div>
              <div className="ui-progress"><span style={{ width: `${tier.seats ? (tier.used / tier.seats) * 100 : 0}%` }} /></div>
              <small>{tier.used} of {tier.seats} seats · {Math.round(tier.share)}% of revenue</small>
            </div>
          </article>
        ))}
      </section>

      <div className="sb-layout">
        <section className="ui-card ui-card--flush">
          <div className="sb-toolbar">
            <div className="ui-search">
              <Search size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search client, plan or ID…" aria-label="Search subscriptions" />
            </div>
            <SegmentedTabs
              size="sm"
              label="Subscription status"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'all', label: 'All', count: SUBSCRIPTIONS.length },
                { value: 'active', label: 'Active', count: counts.active || 0 },
                { value: 'trial', label: 'Trial', count: counts.trial || 0 },
                { value: 'past_due', label: 'Past due', count: counts.past_due || 0, tone: 'bad' },
                { value: 'cancelled', label: 'Cancelled', count: counts.cancelled || 0 },
              ]}
            />
          </div>
          {rows.length ? (
            <div className="sb-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Plan</th>
                    <th>Seats</th>
                    <th>Status</th>
                    <th>Renews</th>
                    <th className="sb-num">MRR</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const plan = planByCode(s.plan);
                    const fill = s.seats ? (s.used / s.seats) * 100 : 0;
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="sb-client">
                            <Avatar name={s.client} />
                            <div>
                              <b>{s.client}</b>
                              <small>{s.id}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="sb-plan">
                            <b>{plan.name}</b>
                            <small>{s.cycle === 'yearly' ? 'Billed yearly' : 'Billed monthly'}</small>
                          </div>
                        </td>
                        <td>
                          <div className="sb-seats">
                            <div className={`ui-progress ${fill >= 95 ? 'sb-full' : ''}`}><span style={{ width: `${fill}%` }} /></div>
                            <small>{s.used}/{s.seats}</small>
                          </div>
                        </td>
                        <td><StatusChip status={s.status} tone={STATUS_TONE[s.status]} /></td>
                        <td><b className="sb-date">{shortDate(s.renews_at)}</b></td>
                        <td className="sb-num"><b className="sb-date">{s.mrr ? money(s.mrr) : '—'}</b></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <UiEmpty icon={CreditCard} title="No subscriptions match" text="Try a different search or status." />
          )}
        </section>

        <aside className="ui-card sb-runway">
          <header className="ui-card-head">
            <div>
              <h3><CalendarClock size={16} /> Renewal runway</h3>
              <p>Next 45 days, overdue first</p>
            </div>
          </header>
          {runway.length ? (
            <ol>
              {runway.map((s) => (
                <li key={s.id} className={s.inDays < 0 ? 'is-late' : s.inDays <= 7 ? 'is-soon' : ''}>
                  <span className="sb-runway-day">
                    <b>{s.inDays < 0 ? Math.abs(s.inDays) : s.inDays}</b>
                    <small>{s.inDays < 0 ? 'late' : 'days'}</small>
                  </span>
                  <div>
                    <b>{s.client}</b>
                    <small>{planByCode(s.plan).name} · {shortDate(s.renews_at)}</small>
                  </div>
                  <em>{s.mrr ? money(s.mrr) : 'Trial'}</em>
                </li>
              ))}
            </ol>
          ) : (
            <UiEmpty icon={CalendarClock} title="Nothing renews soon" />
          )}
        </aside>
      </div>
    </div>
  );
};

export default SubscriptionManagement;
