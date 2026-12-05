/**
 * frontend/src/features/sms/components/SendBulkSmsDialog.jsx
 *
 * Send Bulk SMS to multiple selected leads using an approved message template.
 * Supported across MSG91 and BulkSMS providers.
 *
 * Features:
 * - Country / Prefix segmentation chips (UAE +971, India +91, etc.).
 * - Individual recipient checkboxes to include/exclude specific leads.
 * - Live dynamic preview & variable mapping.
 * - Provider routing & DLT compliance advisory.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Loader2, Send, X, AlertCircle, Users, CheckCircle2,
  Filter, Globe, Check, AlertTriangle, ChevronDown, ChevronUp, Search
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useSmsStore } from '../store/useSmsStore';
import { smsService } from '../services/smsService';
import { useAuth } from '../../../hooks/useAuth';
import { smsParts } from './SmsStatus';
import '../sms.css';

const fill = (body, values) =>
  String(body || '').replace(/##\s*([A-Za-z0-9_]+)\s*##/g, (_, key) => values[key] || `[${key}]`);

// Standard international country calling codes catalog (sorted by prefix length descending for greedy matching)
const COUNTRY_CODES = [
  // 3-digit calling codes
  { code: '971', name: 'UAE', flag: '🇦🇪' },
  { code: '966', name: 'Saudi Arabia', flag: '🇸🇦' },
  { code: '965', name: 'Kuwait', flag: '🇰🇼' },
  { code: '974', name: 'Qatar', flag: '🇶🇦' },
  { code: '968', name: 'Oman', flag: '🇴🇲' },
  { code: '973', name: 'Bahrain', flag: '🇧🇭' },
  { code: '962', name: 'Jordan', flag: '🇯🇴' },
  { code: '961', name: 'Lebanon', flag: '🇱🇧' },
  { code: '964', name: 'Iraq', flag: '🇮🇶' },
  { code: '880', name: 'Bangladesh', flag: '🇧🇩' },
  { code: '852', name: 'Hong Kong', flag: '🇭🇰' },
  { code: '977', name: 'Nepal', flag: '🇳🇵' },
  { code: '960', name: 'Maldives', flag: '🇲🇻' },
  { code: '353', name: 'Ireland', flag: '🇮🇪' },
  { code: '351', name: 'Portugal', flag: '🇵🇹' },
  { code: '358', name: 'Finland', flag: '🇫🇮' },
  { code: '380', name: 'Ukraine', flag: '🇺🇦' },
  { code: '234', name: 'Nigeria', flag: '🇳🇬' },
  { code: '254', name: 'Kenya', flag: '🇰🇪' },
  { code: '212', name: 'Morocco', flag: '🇲🇦' },
  { code: '216', name: 'Tunisia', flag: '🇹🇳' },
  { code: '420', name: 'Czechia', flag: '🇨🇿' },
  { code: '421', name: 'Slovakia', flag: '🇸🇰' },
  // 2-digit calling codes
  { code: '91', name: 'India', flag: '🇮🇳' },
  { code: '44', name: 'UK', flag: '🇬🇧' },
  { code: '61', name: 'Australia', flag: '🇦🇺' },
  { code: '65', name: 'Singapore', flag: '🇸🇬' },
  { code: '60', name: 'Malaysia', flag: '🇲🇾' },
  { code: '62', name: 'Indonesia', flag: '🇮🇩' },
  { code: '63', name: 'Philippines', flag: '🇵🇭' },
  { code: '64', name: 'New Zealand', flag: '🇳🇿' },
  { code: '66', name: 'Thailand', flag: '🇹🇭' },
  { code: '81', name: 'Japan', flag: '🇯🇵' },
  { code: '82', name: 'South Korea', flag: '🇰🇷' },
  { code: '84', name: 'Vietnam', flag: '🇻🇳' },
  { code: '86', name: 'China', flag: '🇨🇳' },
  { code: '90', name: 'Turkey', flag: '🇹🇷' },
  { code: '92', name: 'Pakistan', flag: '🇵🇰' },
  { code: '94', name: 'Sri Lanka', flag: '🇱🇰' },
  { code: '95', name: 'Myanmar', flag: '🇲🇲' },
  { code: '98', name: 'Iran', flag: '🇮🇷' },
  { code: '20', name: 'Egypt', flag: '🇪🇬' },
  { code: '27', name: 'South Africa', flag: '🇿🇦' },
  { code: '30', name: 'Greece', flag: '🇬🇷' },
  { code: '31', name: 'Netherlands', flag: '🇳🇱' },
  { code: '32', name: 'Belgium', flag: '🇧🇪' },
  { code: '33', name: 'France', flag: '🇫🇷' },
  { code: '34', name: 'Spain', flag: '🇪🇸' },
  { code: '39', name: 'Italy', flag: '🇮🇹' },
  { code: '49', name: 'Germany', flag: '🇩🇪' },
  { code: '41', name: 'Switzerland', flag: '🇨🇭' },
  { code: '43', name: 'Austria', flag: '🇦🇹' },
  { code: '46', name: 'Sweden', flag: '🇸🇪' },
  { code: '47', name: 'Norway', flag: '🇳🇴' },
  { code: '48', name: 'Poland', flag: '🇵🇱' },
  { code: '55', name: 'Brazil', flag: '🇧🇷' },
  { code: '52', name: 'Mexico', flag: '🇲🇽' },
  // 1-digit calling codes
  { code: '1', name: 'USA/CA', flag: '🇺🇸' },
  { code: '7', name: 'Russia/KZ', flag: '🇷🇺' },
];

function detectCountry(phone) {
  if (!phone || !String(phone).trim()) {
    return { key: 'none', label: 'No Phone', name: 'No Phone', code: '', flag: '⚠️' };
  }
  let cleaned = String(phone).trim();
  if (cleaned.startsWith('00')) cleaned = cleaned.slice(2);
  cleaned = cleaned.replace(/\D/g, '');
  if (!cleaned) {
    return { key: 'none', label: 'No Phone', name: 'No Phone', code: '', flag: '⚠️' };
  }

  // Greedy match against standard country calling codes
  for (const entry of COUNTRY_CODES) {
    if (cleaned.startsWith(entry.code)) {
      return {
        key: entry.code,
        label: `${entry.name} (+${entry.code})`,
        name: entry.name,
        code: entry.code,
        flag: entry.flag,
      };
    }
  }

  // Fallback for unlisted international prefixes
  const fallbackPrefix = cleaned.length >= 10 ? cleaned.slice(0, 3) : 'other';
  return {
    key: `other_${fallbackPrefix}`,
    label: `Other (+${fallbackPrefix})`,
    name: 'Other',
    code: fallbackPrefix,
    flag: '🌐',
  };
}

export default function SendBulkSmsDialog({
  open,
  onClose,
  selectedLeads = [],
  onSent,
}) {
  const { panel } = useAuth();
  const isAdmin = panel === 'client_admin';
  const { status: smsStatus, templates, isLoadingTemplates, fetchTemplates } = useSmsStore();

  const [templateId, setTemplateId] = useState('');
  const [customVariables, setCustomVariables] = useState({});
  const [loadError, setLoadError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Recipient filtering & inclusion states
  const [countryFilter, setCountryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [recipientSearch, setRecipientSearch] = useState('');
  const [includedIds, setIncludedIds] = useState(new Set());
  const [showRecipientsList, setShowRecipientsList] = useState(true);

  // Initialize selected recipients on open
  useEffect(() => {
    if (!open) return;
    setTemplateId('');
    setCustomVariables({});
    setLoadError('');
    setCountryFilter('all');
    setStatusFilter('all');
    setRecipientSearch('');

    const initialValidIds = new Set(
      selectedLeads
        .filter((l) => Boolean(l.phone && String(l.phone).trim()))
        .map((l) => l.lead_id || l.id)
    );
    setIncludedIds(initialValidIds);

    fetchTemplates().then((result) => {
      if (result?.error) setLoadError(result.error);
      else if (Array.isArray(result) && result.length === 1) {
        setTemplateId(result[0].templateId);
      }
    });
  }, [open, selectedLeads, fetchTemplates]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !isSubmitting) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSubmitting, onClose]);

  // Enriched lead objects with detected country
  const enrichedLeads = useMemo(() => {
    return selectedLeads.map((lead) => {
      const id = lead.lead_id || lead.id;
      const country = detectCountry(lead.phone);
      const hasPhone = Boolean(lead.phone && String(lead.phone).trim());
      return { ...lead, id, country, hasPhone };
    });
  }, [selectedLeads]);

  // Country groups dynamically detected among selected leads
  const countryGroups = useMemo(() => {
    const map = new Map();
    let totalWithPhone = 0;

    enrichedLeads.forEach((lead) => {
      if (!lead.hasPhone) return;
      totalWithPhone += 1;
      const { key, label, flag, name, code } = lead.country;
      if (!map.has(key)) {
        map.set(key, { key, label, flag, name, code, count: 0 });
      }
      map.get(key).count += 1;
    });

    const list = Array.from(map.values()).sort((a, b) => b.count - a.count);
    return { total: totalWithPhone, list };
  }, [enrichedLeads]);

  // Filtered leads displayed in the checklist
  const displayedLeads = useMemo(() => {
    return enrichedLeads.filter((lead) => {
      if (countryFilter !== 'all' && lead.country.key !== countryFilter) return false;
      if (statusFilter !== 'all' && (lead.status || '').toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (recipientSearch.trim()) {
        const q = recipientSearch.toLowerCase();
        const matchName = (lead.name || '').toLowerCase().includes(q);
        const matchPhone = (lead.phone || '').includes(q);
        const matchCompany = (lead.company_name || '').toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchCompany) return false;
      }
      return true;
    });
  }, [enrichedLeads, countryFilter, statusFilter, recipientSearch]);

  const activeRecipientsCount = useMemo(() => {
    return enrichedLeads.filter((l) => l.hasPhone && includedIds.has(l.id)).length;
  }, [enrichedLeads, includedIds]);

  const template = useMemo(
    () => templates.find((t) => t.templateId === templateId),
    [templates, templateId]
  );

  // Template variables that require manual input (excluding auto-resolved lead fields)
  const customVarFields = useMemo(() => {
    if (!template?.variables || !Array.isArray(template.variables)) return [];
    const autoKeys = new Set(['name', 'first_name', 'last_name', 'company', 'company_name', 'phone', 'email', 'lead_name']);
    return template.variables.filter((v) => !autoKeys.has(String(v.key || '').toLowerCase()));
  }, [template]);

  // Dynamic preview using the first included active lead
  const firstIncludedLead = useMemo(() => {
    return enrichedLeads.find((l) => l.hasPhone && includedIds.has(l.id)) || enrichedLeads[0];
  }, [enrichedLeads, includedIds]);

  const sampleValues = useMemo(() => {
    if (!template) return {};
    const values = { ...customVariables };
    if (firstIncludedLead) {
      values.name = firstIncludedLead.name || firstIncludedLead.first_name || 'Customer';
      values.company = firstIncludedLead.company_name || firstIncludedLead.company || 'Our Company';
      values.phone = firstIncludedLead.phone || '';
      values.email = firstIncludedLead.email || '';
    }
    return values;
  }, [template, firstIncludedLead, customVariables]);

  const preview = template ? fill(template.body, sampleValues) : '';
  const canSend = template && activeRecipientsCount > 0 && !isSubmitting;

  if (!open) return null;

  // Toggle single lead in/out
  const toggleLeadInclusion = (id) => {
    setIncludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Quick select all in current filtered view
  const selectAllFiltered = () => {
    setIncludedIds((prev) => {
      const next = new Set(prev);
      displayedLeads.forEach((l) => {
        if (l.hasPhone) next.add(l.id);
      });
      return next;
    });
  };

  // Quick deselect all in current filtered view
  const deselectAllFiltered = () => {
    setIncludedIds((prev) => {
      const next = new Set(prev);
      displayedLeads.forEach((l) => next.delete(l.id));
      return next;
    });
  };

  // Filter country preset shortcut
  const applyCountryPreset = (key) => {
    setCountryFilter(key);
    if (key === 'all') {
      const allValid = new Set(enrichedLeads.filter((l) => l.hasPhone).map((l) => l.id));
      setIncludedIds(allValid);
    } else {
      const matching = new Set(enrichedLeads.filter((l) => l.hasPhone && l.country.key === key).map((l) => l.id));
      setIncludedIds(matching);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSend) return;

    const leadIdsToSend = Array.from(includedIds).filter((id) =>
      enrichedLeads.some((l) => l.id === id && l.hasPhone)
    );

    if (leadIdsToSend.length === 0) {
      toast.error('Please include at least one lead with a valid phone number.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await smsService.sendBulkMessage({
        leadIds: leadIdsToSend,
        templateId,
        customVariables,
      });

      if (res.queued > 0) {
        toast.success(
          `Bulk SMS dispatched! ${res.queued} message(s) queued for delivery.`
        );
        onSent?.(res);
        onClose?.();
      } else if (res.errors?.length) {
        toast.error(res.errors[0]?.error || 'Failed to send bulk SMS.');
      } else {
        toast.info('No messages were queued.');
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Could not send bulk SMS.';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="sms-dialog-backdrop" role="presentation" onClick={() => !isSubmitting && onClose?.()}>
      <form
        className="sms-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-bulk-sms-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        style={{ maxWidth: 640 }}
      >
        <header>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} style={{ color: 'var(--pa-accent-fg, #0284c7)' }} />
              <h2 id="send-bulk-sms-title" style={{ margin: 0 }}>Send Bulk SMS Campaign</h2>
            </div>
            <p style={{ marginTop: 4 }}>
              Filter and customize target recipients from your selected leads.
            </p>
          </div>
          <button
            type="button"
            className="sms-dialog-close"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>

        <div className="sms-dialog-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
          {/* 1. Country & Gateway Filter Chips */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--pa-text-2, #334155)' }}>
                Filter by Destination Country:
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--pa-text-3, #64748b)' }}>
                Selected: <strong>{activeRecipientsCount}</strong> of {selectedLeads.length} leads
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {/* All Countries Chip */}
              <button
                type="button"
                onClick={() => applyCountryPreset('all')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 600,
                  border: countryFilter === 'all' ? '1.5px solid var(--pa-accent, #0284c7)' : '1px solid var(--pa-line-3, #cbd5e1)',
                  background: countryFilter === 'all' ? 'var(--pa-accent-tint, #e0f2fe)' : 'var(--pa-surface-1, #ffffff)',
                  color: countryFilter === 'all' ? 'var(--pa-accent-fg, #0369a1)' : 'var(--pa-text-2, #475569)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  transition: 'all 0.15s ease',
                }}
              >
                <span>🌐 All Countries</span>
                <span
                  style={{
                    fontSize: 11,
                    background: countryFilter === 'all' ? 'var(--pa-accent, #0284c7)' : 'var(--pa-fill-3, #e2e8f0)',
                    color: countryFilter === 'all' ? '#ffffff' : 'var(--pa-text-2, #475569)',
                    padding: '1px 6px',
                    borderRadius: 10,
                  }}
                >
                  {countryGroups.total}
                </span>
              </button>

              {/* Dynamic Country Filter Chips */}
              {countryGroups.list.map((c) => {
                const isSelected = countryFilter === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => applyCountryPreset(c.key)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 600,
                      border: isSelected ? '1.5px solid var(--pa-accent, #0284c7)' : '1px solid var(--pa-line-3, #cbd5e1)',
                      background: isSelected ? 'var(--pa-accent-tint, #e0f2fe)' : 'var(--pa-surface-1, #ffffff)',
                      color: isSelected ? 'var(--pa-accent-fg, #0369a1)' : 'var(--pa-text-2, #475569)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span>{c.flag} {c.label}</span>
                    <span
                      style={{
                        fontSize: 11,
                        background: isSelected ? 'var(--pa-accent, #0284c7)' : 'var(--pa-fill-3, #e2e8f0)',
                        color: isSelected ? '#ffffff' : 'var(--pa-text-2, #475569)',
                        padding: '1px 6px',
                        borderRadius: 10,
                      }}
                    >
                      {c.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Expandable Recipient Checklist */}
          <div
            style={{
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              borderRadius: 8,
              background: 'var(--pa-fill-1, #f8fafc)',
              overflow: 'hidden',
            }}
          >
            <div
              onClick={() => setShowRecipientsList(!showRecipientsList)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: 'var(--pa-fill-2, #f1f5f9)',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--pa-text-2, #334155)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} style={{ color: 'var(--pa-ok, #16a34a)' }} />
                <span>
                  Recipients Checklist ({activeRecipientsCount} of {displayedLeads.length} selected)
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  onClick={(e) => { e.stopPropagation(); selectAllFiltered(); }}
                  style={{ color: 'var(--pa-accent-fg, #0284c7)', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Select All
                </span>
                <span
                  onClick={(e) => { e.stopPropagation(); deselectAllFiltered(); }}
                  style={{ color: 'var(--pa-text-3, #64748b)', fontSize: 11, cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Clear
                </span>
                {showRecipientsList ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </div>
            </div>

            {showRecipientsList && (
              <div style={{ padding: '8px 12px', maxHeight: 180, overflowY: 'auto' }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  {displayedLeads.map((lead) => {
                    const isChecked = includedIds.has(lead.id) && lead.hasPhone;
                    return (
                      <label
                        key={lead.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: isChecked ? 'var(--pa-surface-1, #ffffff)' : 'var(--pa-fill-1, #f8fafc)',
                          border: isChecked ? '1px solid var(--pa-accent-line, #bae6fd)' : '1px solid var(--pa-line-2, #e2e8f0)',
                          opacity: lead.hasPhone ? 1 : 0.6,
                          cursor: lead.hasPhone ? 'pointer' : 'not-allowed',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!lead.hasPhone}
                            onChange={() => toggleLeadInclusion(lead.id)}
                            style={{ cursor: lead.hasPhone ? 'pointer' : 'not-allowed' }}
                          />
                          <span style={{ fontWeight: 600, color: 'var(--pa-text-1, #0f172a)' }}>
                            {lead.name}
                          </span>
                          {lead.business_type && (
                            <span style={{ fontSize: 10, background: 'var(--pa-fill-3, #e2e8f0)', padding: '1px 4px', borderRadius: 4 }}>
                              {lead.business_type}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {lead.hasPhone ? (
                            <span style={{ color: 'var(--pa-text-2, #334155)', fontFamily: 'monospace', fontSize: 11.5 }}>
                              {lead.phone}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--pa-bad, #dc2626)', fontSize: 11 }}>
                              No phone
                            </span>
                          )}
                          <span style={{ fontSize: 11, background: 'var(--pa-accent-tint, #e0f2fe)', padding: '2px 6px', borderRadius: 4, color: 'var(--pa-accent-fg, #0369a1)' }}>
                            {lead.country.flag} {lead.country.label}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. Template Selection */}
          {isLoadingTemplates ? (
            <div className="sms-empty" style={{ padding: 20 }}>
              <Loader2 className="sms-spin" size={20} />
              <span>Loading message templates…</span>
            </div>
          ) : loadError ? (
            <div className="sms-notice tone-red">
              <AlertCircle size={16} />
              <span>{loadError}</span>
            </div>
          ) : templates.length === 0 ? (
            <div className="sms-notice tone-amber" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>No message templates are available yet.</span>
              </div>
              {isAdmin ? (
                <div style={{ alignSelf: 'flex-start' }}>
                  <Link
                    to="/module/sms?tab=templates"
                    className="sms-btn sms-btn-primary sms-btn-sm"
                    onClick={onClose}
                    style={{ textDecoration: 'none' }}
                  >
                    Add message template
                  </Link>
                </div>
              ) : (
                <small className="muted">Please ask your workspace admin to add a message template.</small>
              )}
            </div>
          ) : (
            <>
              <label className="sms-field">
                Select Template
                <select
                  className="sms-select"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  required
                >
                  <option value="">Choose a template…</option>
                  {templates.map((t) => (
                    <option key={t.templateId} value={t.templateId}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>

              {/* Dynamic Campaign Variables (for template placeholders not auto-mapped from lead profile) */}
              {customVarFields.length > 0 && (
                <div style={{ display: 'grid', gap: 8, background: 'var(--pa-fill-1, #f8fafc)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--pa-text-2, #334155)' }}>
                    Campaign Variables (shared across leads):
                  </span>
                  {customVarFields.map((v) => (
                    <label key={v.key} className="sms-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: 12 }}>{v.label || v.key}</span>
                      <input
                        className="sms-input"
                        value={customVariables[v.key] || ''}
                        onChange={(e) =>
                          setCustomVariables((prev) => ({ ...prev, [v.key]: e.target.value }))
                        }
                        placeholder={`Enter ${v.label || v.key}`}
                      />
                    </label>
                  ))}
                </div>
              )}

              {/* Dynamic Sample Preview */}
              {template && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <span className="sms-field" style={{ display: 'block' }}>
                    Sample Preview {firstIncludedLead?.name ? `(for ${firstIncludedLead.name})` : ''}
                  </span>
                  <div className="sms-preview" style={{ background: 'var(--pa-fill-1, #f8fafc)', border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
                    {preview}
                  </div>
                  <div className="sms-preview-meta">
                    <span style={{ color: 'var(--pa-text-3, #64748b)' }}>
                      Placeholders like <code>##name##</code> and <code>##company##</code> are personalized automatically for each lead.
                    </span>
                    <span>
                      {preview.length} chars · {smsParts(preview)} SMS/lead
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <footer>
          <button
            type="button"
            className="sms-btn sms-btn-light"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="sms-btn sms-btn-primary"
            disabled={!canSend}
            style={{ minWidth: 160 }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={15} className="sms-spin" /> Sending…
              </>
            ) : (
              <>
                <Send size={15} /> Send to {activeRecipientsCount} Lead{activeRecipientsCount === 1 ? '' : 's'}
              </>
            )}
          </button>
        </footer>
      </form>
    </div>
  );
}
