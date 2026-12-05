import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { ArrowLeft, Check, CreditCard, Minus, Plus, Sparkles, Info } from 'lucide-react';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import { PLANS, MODULE_ADDONS, SUBSCRIPTIONS, money } from './subscriptionSamples';
import './subscriptions.css';

const CLIENTS = [...new Set(SUBSCRIPTIONS.map((s) => s.client))].sort();
const YEARLY_DISCOUNT = 0.15;

const CreateSubscription = () => {
  const navigate = useNavigate();
  const [client, setClient] = useState('');
  const [planCode, setPlanCode] = useState('growth');
  const [cycle, setCycle] = useState('monthly');
  const [seats, setSeats] = useState(20);
  const [addons, setAddons] = useState([]);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trial, setTrial] = useState(false);
  const [touched, setTouched] = useState(false);

  const plan = PLANS.find((p) => p.code === planCode);
  const seatLimit = plan.seats;

  const quote = useMemo(() => {
    const seatCost = plan.price * seats;
    const addonCost = MODULE_ADDONS.filter((a) => addons.includes(a.code)).reduce((t, a) => t + a.price * seats, 0);
    const monthly = seatCost + addonCost;
    const discount = cycle === 'yearly' ? monthly * 12 * YEARLY_DISCOUNT : 0;
    const due = cycle === 'yearly' ? monthly * 12 - discount : monthly;
    return { seatCost, addonCost, monthly, discount, due };
  }, [plan, seats, addons, cycle]);

  const changeSeats = (next) => setSeats(Math.max(1, Math.min(seatLimit, Number(next) || 1)));
  const toggleAddon = (code) => setAddons((list) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]));

  const onPlan = (code) => {
    setPlanCode(code);
    const next = PLANS.find((p) => p.code === code);
    setSeats((s) => Math.min(s, next.seats));
  };

  const submit = (event) => {
    event.preventDefault();
    setTouched(true);
    if (!client) return;
    toast.info('Preview only: the subscription API is not connected yet, so nothing was saved.');
  };

  return (
    <div className="ui-page sb-page">
      <PageHeader
        icon={CreditCard}
        crumbs={['Platform', 'Subscriptions', 'Create']}
        title="Create subscription"
        subtitle="Choose a plan, size the seats and review the quote before activating."
        actions={(
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => navigate('/platform/subscriptions')}>
            <ArrowLeft size={15} /> All subscriptions
          </button>
        )}
      />

      <p className="sb-sample"><Info size={14} /> Sample plans and prices. Saving is disabled until the subscription API is connected.</p>

      <form className="sc-layout" onSubmit={submit} id="sc-form" noValidate>
        <div className="sc-main">
          <section className="ui-card sc-block">
            <header><span className="sc-step">1</span><div><h3>Client</h3><p>Which workspace is this subscription for?</p></div></header>
            <div className="sc-grid">
              <label className="ui-field">
                <span>Client workspace</span>
                <select className="ui-select" value={client} onChange={(e) => setClient(e.target.value)} aria-invalid={touched && !client}>
                  <option value="">Select a client…</option>
                  {CLIENTS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                {touched && !client && <span className="ui-field-error">Choose a client to continue.</span>}
              </label>
              <label className="ui-field">
                <span>Start date</span>
                <input type="date" className="ui-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </label>
            </div>
            <label className="sc-check">
              <input type="checkbox" checked={trial} onChange={(e) => setTrial(e.target.checked)} />
              <span><b>Start with a 14-day trial</b><small>Billing begins when the trial ends.</small></span>
            </label>
          </section>

          <section className="ui-card sc-block">
            <header><span className="sc-step">2</span><div><h3>Plan</h3><p>Every plan includes unlimited records and standard support.</p></div></header>
            <div className="sc-plans" role="radiogroup" aria-label="Plan">
              {PLANS.map((p) => (
                <label key={p.code} className={`sc-plan ${planCode === p.code ? 'is-on' : ''}`}>
                  <input type="radio" name="plan" value={p.code} checked={planCode === p.code} onChange={() => onPlan(p.code)} />
                  <span className="sc-plan-top">
                    <b>{p.name}</b>
                    {p.featured && <em><Sparkles size={11} /> Popular</em>}
                    <i className="sc-radio" aria-hidden="true">{planCode === p.code && <Check size={12} />}</i>
                  </span>
                  <strong>{money(p.price)}<small>/seat · mo</small></strong>
                  <small className="sc-plan-blurb">{p.blurb}</small>
                  <span className="sc-plan-mods">
                    {p.modules.slice(0, 4).map((m) => <span key={m}>{m}</span>)}
                    {p.modules.length > 4 && <span>+{p.modules.length - 4}</span>}
                  </span>
                  <small className="sc-plan-cap">Up to {p.seats} seats</small>
                </label>
              ))}
            </div>
          </section>

          <section className="ui-card sc-block">
            <header><span className="sc-step">3</span><div><h3>Seats & billing</h3><p>Yearly billing saves {YEARLY_DISCOUNT * 100}%.</p></div></header>
            <div className="sc-seat-row">
              <div className="sc-stepper">
                <button type="button" onClick={() => changeSeats(seats - 1)} aria-label="Fewer seats" disabled={seats <= 1}><Minus size={15} /></button>
                <input type="number" min="1" max={seatLimit} value={seats} onChange={(e) => changeSeats(e.target.value)} aria-label="Seats" />
                <button type="button" onClick={() => changeSeats(seats + 1)} aria-label="More seats" disabled={seats >= seatLimit}><Plus size={15} /></button>
              </div>
              <input
                type="range"
                className="sc-range"
                min="1"
                max={seatLimit}
                value={seats}
                onChange={(e) => changeSeats(e.target.value)}
                aria-label="Seats slider"
                style={{ '--fill': `${(seats / seatLimit) * 100}%` }}
              />
              <SegmentedTabs
                size="sm"
                label="Billing cycle"
                value={cycle}
                onChange={setCycle}
                options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]}
              />
            </div>
          </section>

          <section className="ui-card sc-block">
            <header><span className="sc-step">4</span><div><h3>Add-on modules</h3><p>Priced per seat, per month.</p></div></header>
            <div className="sc-addons">
              {MODULE_ADDONS.map((a) => {
                const on = addons.includes(a.code);
                return (
                  <button type="button" key={a.code} className={`sc-addon ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => toggleAddon(a.code)}>
                    <i aria-hidden="true">{on ? <Check size={13} /> : <Plus size={13} />}</i>
                    <b>{a.name}</b>
                    <small>+{money(a.price)}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="sc-quote">
          <div className="ui-card sc-receipt">
            <span className="sc-receipt-eyebrow">Quote</span>
            <h3>{client || 'No client selected'}</h3>
            <p>{plan.name} · {seats} seats · {cycle === 'yearly' ? 'Yearly' : 'Monthly'}</p>
            <dl>
              <div><dt>{plan.name} seats</dt><dd>{money(quote.seatCost)}</dd></div>
              <div><dt>Add-ons ({addons.length})</dt><dd>{money(quote.addonCost)}</dd></div>
              <div><dt>Monthly subtotal</dt><dd>{money(quote.monthly)}</dd></div>
              {cycle === 'yearly' && <div className="is-save"><dt>Yearly saving</dt><dd>−{money(quote.discount)}</dd></div>}
            </dl>
            <div className="sc-due">
              <span>{trial ? 'Due after trial' : 'Due today'}</span>
              <strong>{money(quote.due)}</strong>
              <small>{cycle === 'yearly' ? 'per year' : 'per month'}</small>
            </div>
            <button type="submit" form="sc-form" className="ui-btn ui-btn--primary sc-submit">
              <Check size={15} /> Activate subscription
            </button>
            <button type="button" className="ui-btn ui-btn--ghost sc-submit" onClick={() => navigate('/platform/subscriptions')}>Cancel</button>
          </div>
        </aside>
      </form>
    </div>
  );
};

export default CreateSubscription;
