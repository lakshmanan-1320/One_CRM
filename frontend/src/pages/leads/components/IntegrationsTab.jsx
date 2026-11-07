import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Globe, Webhook, Key, RefreshCw, CheckCircle2, AlertCircle, XCircle,
  Copy, Check, Plus, Trash2, Shield, ExternalLink, Code2, Play, Eye,
  Search, Filter, ChevronLeft, ChevronRight, X, AlertTriangle, ArrowRight,
  ShieldAlert, Clock, CheckSquare, Square, FileSpreadsheet, Sparkles,
  Share2, Megaphone
} from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';
import ConfirmDialog from './ConfirmDialog';

export default function IntegrationsTab({ leadSources = [] }) {
  const [integrations, setIntegrations] = useState([]);
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);

  // Modals & Drawers
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [snippetData, setSnippetData] = useState(null);
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [eventsData, setEventsData] = useState([]);
  const [selectedIntegration, setSelectedIntegration] = useState(null);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [selectedEventDetail, setSelectedEventDetail] = useState(null);

  // Events Table Filtering & Pagination
  const [eventSearch, setEventSearch] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState('all');
  const [eventPage, setEventPage] = useState(1);
  const EVENTS_PER_PAGE = 8;

  // Wizard state & Inline Validation
  const [wizardProvider, setWizardProvider] = useState('website_form');
  const [wizardName, setWizardName] = useState('');
  const [wizardNameError, setWizardNameError] = useState('');
  const [wizardSourceId, setWizardSourceId] = useState('');
  const [wizardAssignmentMode, setWizardAssignmentMode] = useState('manual');
  const [wizardAllowedOrigins, setWizardAllowedOrigins] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Google Sheets mapping & test row state
  const [sheetHeadersInput, setSheetHeadersInput] = useState('Full Name, Work Email, Mobile Phone, Company Name, Job Title, Inquiry Notes, Deal Value');
  const [sheetFieldMapping, setSheetFieldMapping] = useState([
    { header: 'Full Name', fieldKey: 'name' },
    { header: 'Work Email', fieldKey: 'email' },
    { header: 'Mobile Phone', fieldKey: 'phone' },
    { header: 'Company Name', fieldKey: 'company_name' },
    { header: 'Job Title', fieldKey: 'job_title' },
    { header: 'Inquiry Notes', fieldKey: 'notes' },
    { header: 'Deal Value', fieldKey: 'estimated_value' }
  ]);
  const [autoSuggesting, setAutoSuggesting] = useState(false);
  const [autoSuggestError, setAutoSuggestError] = useState('');
  const [sendingTestRow, setSendingTestRow] = useState(false);
  const [testRowResult, setTestRowResult] = useState(null);

  // Meta Lead Ads & Google Ads configuration state
  const [wizardMetaPageId, setWizardMetaPageId] = useState('');
  const [wizardMetaPageToken, setWizardMetaPageToken] = useState('');
  const [wizardGoogleKey, setWizardGoogleKey] = useState('');

  // Secrets One-Time Display Modal State
  const [createdSecretResult, setCreatedSecretResult] = useState(null);
  const [savedSecretConfirmed, setSavedSecretConfirmed] = useState(false);

  // Destructive Confirm Dialog State
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    confirmVariant: 'danger',
    loading: false,
    onConfirm: () => {},
  });

  // Copy state
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Keyboard accessibility: Escape key closes modals and drawers
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedEventDetail) {
          setSelectedEventDetail(null);
        } else if (snippetModalOpen) {
          setSnippetModalOpen(false);
        } else if (eventsModalOpen) {
          setEventsModalOpen(false);
        } else if (wizardOpen && !createdSecretResult) {
          setWizardOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedEventDetail, snippetModalOpen, eventsModalOpen, wizardOpen, createdSecretResult]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const [intRes, provRes] = await Promise.all([
        leadService.getIntegrations().catch((err) => {
          throw err;
        }),
        leadService.getIntegrationProviders().catch(() => ({ data: { data: [] } })),
      ]);
      setIntegrations(intRes.data?.data || intRes.data || []);
      setProviders(provRes.data?.data || provRes.data || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.message || 'Failed to load integrations catalog';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Validation
  const validateStep1 = () => {
    if (!wizardName.trim()) {
      setWizardNameError('Integration name is required');
      return false;
    }
    setWizardNameError('');
    return true;
  };

  const handleNextStep = () => {
    if (wizardStep === 1) {
      if (!validateStep1()) return;
      setWizardStep(2);
    } else if (wizardStep === 2) {
      setWizardStep(3);
    }
  };

  const handleAutoSuggestMapping = async () => {
    setAutoSuggesting(true);
    setAutoSuggestError('');
    try {
      if (!sheetHeadersInput.trim()) {
        throw new Error('Please enter at least one sheet header column');
      }
      const headers = sheetHeadersInput.split(',').map((h) => h.trim()).filter(Boolean);
      if (headers.length === 0) {
        throw new Error('No valid column headers parsed');
      }

      let availableFields = [
        { field_key: 'name', label: 'Full Name' },
        { field_key: 'email', label: 'Email Address' },
        { field_key: 'phone', label: 'Phone Number' },
        { field_key: 'company_name', label: 'Company Name' },
        { field_key: 'job_title', label: 'Job Title' },
        { field_key: 'notes', label: 'Notes / Inquiry' },
        { field_key: 'estimated_value', label: 'Estimated Deal Value' }
      ];

      try {
        const fRes = await leadService.getFormFields();
        const customFields = fRes.data?.data || fRes.data || [];
        if (Array.isArray(customFields) && customFields.length > 0) {
          availableFields = [
            ...availableFields,
            ...customFields.filter((cf) => !availableFields.some((af) => af.field_key === cf.field_key))
          ];
        }
      } catch {}

      const SYNONYM_MAP = {
        name: ['name', 'full name', 'lead name', 'contact name'],
        email: ['email', 'email address', 'work email', 'business email'],
        phone: ['phone', 'phone number', 'mobile', 'mobile number', 'whatsapp', 'cell'],
        company_name: ['company', 'company name', 'business name', 'organization'],
        job_title: ['job title', 'title', 'position', 'role', 'designation'],
        notes: ['notes', 'message', 'comments', 'inquiry', 'requirement'],
        estimated_value: ['value', 'deal value', 'budget', 'estimated budget', 'amount', 'price']
      };

      const newMapping = headers.map((rawHeader) => {
        const clean = rawHeader.toLowerCase().trim().replace(/[^a-z0-9\s_]/g, '');
        let matchedKey = '';

        const exact = availableFields.find((f) => f.field_key === clean || (f.label || '').toLowerCase() === clean);
        if (exact) {
          matchedKey = exact.field_key;
        } else {
          for (const [targetKey, syns] of Object.entries(SYNONYM_MAP)) {
            if (syns.some((s) => clean.includes(s) || s.includes(clean))) {
              matchedKey = targetKey;
              break;
            }
          }
        }
        return { header: rawHeader, fieldKey: matchedKey || '' };
      });

      setSheetFieldMapping(newMapping);
      toast.success(`Auto-suggested mapping for ${newMapping.length} header(s)`);
    } catch (err) {
      setAutoSuggestError(err.message || 'Failed to auto-suggest mappings');
      toast.error(err.message || 'Failed to auto-suggest mappings');
    } finally {
      setAutoSuggesting(false);
    }
  };

  const handleSendTestRow = async () => {
    if (!createdSecretResult?.publicKey || !createdSecretResult?.signingSecret) return;
    setSendingTestRow(true);
    setTestRowResult(null);
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const rowPayload = {
        is_test: true,
        row_number: 1,
        sheet_id: 'test_sheet',
        data: {
          'Full Name': 'E2E Test Lead',
          'Email': 'e2e.test.sheets@example.com',
          'Phone': '+1 555-0199',
          'Company': 'Acme Global',
          'Notes': 'Test lead created via Send Test Row'
        }
      };
      const rawBody = JSON.stringify(rowPayload);

      // Compute HMAC-SHA256 signature
      const enc = new TextEncoder();
      const key = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(createdSecretResult.signingSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const signatureBuffer = await window.crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
      const signature = Array.from(new Uint8Array(signatureBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      const res = await fetch(`/api/v1/public/integrations/sheets/${createdSecretResult.publicKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Timestamp': String(timestamp),
          'X-Webhook-Id': `test_evt_${Date.now()}`
        },
        body: rawBody
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to send test row');
      }

      setTestRowResult({ success: true, message: 'Test row verified successfully! Integration is now Verified (no lead created).' });
      toast.success('Test row verified! Integration is Verified.');
      loadData();
    } catch (err) {
      setTestRowResult({ success: false, message: err.message || 'Error sending test row' });
      toast.error(err.message || 'Error sending test row');
    } finally {
      setSendingTestRow(false);
    }
  };

  const handleCreateIntegration = async (e) => {
    if (e) e.preventDefault();
    if (!validateStep1()) {
      setWizardStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const mappingObj = {};
      sheetFieldMapping.forEach((m) => {
        if (m.header && m.fieldKey) mappingObj[m.header] = m.fieldKey;
      });

      const payload = {
        provider_code: wizardProvider,
        name: wizardName.trim(),
        lead_source_id: wizardSourceId || null,
        assignment_mode: wizardAssignmentMode,
        allowed_domains:
          wizardProvider === 'website_form' && wizardAllowedOrigins.trim()
            ? wizardAllowedOrigins.split(',').map((s) => s.trim()).filter(Boolean)
            : null,
        page_id: wizardProvider === 'meta_lead_ads' && wizardMetaPageId.trim() ? wizardMetaPageId.trim() : null,
        page_access_token: wizardProvider === 'meta_lead_ads' && wizardMetaPageToken.trim() ? wizardMetaPageToken.trim() : null,
        config:
          wizardProvider === 'google_sheets'
            ? { fieldMapping: mappingObj }
            : wizardProvider === 'google_ads' && wizardGoogleKey.trim()
            ? { google_key: wizardGoogleKey.trim() }
            : null,
        configuration:
          wizardProvider === 'google_sheets'
            ? { fieldMapping: mappingObj }
            : wizardProvider === 'google_ads' && wizardGoogleKey.trim()
            ? { google_key: wizardGoogleKey.trim() }
            : null
      };
      const res = await leadService.createIntegration(payload);
      const data = res.data?.data || res.data;
      setCreatedSecretResult(data);
      setSavedSecretConfirmed(false);
      setTestRowResult(null);
      toast.success('Integration created successfully');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to create integration');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSnippet = async (item) => {
    setSelectedIntegration(item);
    try {
      const res = await leadService.getIntegrationSnippet(item.integration_id);
      setSnippetData(res.data?.data || res.data);
      setSnippetModalOpen(true);
    } catch (err) {
      toast.error('Failed to load integration setup snippet');
    }
  };

  const handleTestPing = async (item) => {
    try {
      const res = await leadService.testIntegration(item.integration_id);
      const data = res.data?.data || res.data;
      if (data?.success) {
        toast.success(`Test event delivered! Lead ID: ${data.leadId}`);
      } else {
        toast.warn('Test event failed delivery');
      }
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to send test ping');
    }
  };

  const handleOpenEvents = async (item) => {
    setSelectedIntegration(item);
    setEventsModalOpen(true);
    setEventsLoading(true);
    setEventPage(1);
    setSelectedEventDetail(null);
    try {
      const res = await leadService.getIntegrationEvents(item.integration_id);
      setEventsData(res.data?.data || res.data || []);
    } catch (err) {
      toast.error('Failed to load event audit logs');
    } finally {
      setEventsLoading(false);
    }
  };

  const requestRotateSecret = (item) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Rotate Signing Secret',
      message: `Rotate signing secret for "${item.name}"? The previous secret will remain valid for up to 24 hours while callers update their credentials.`,
      confirmText: 'Rotate Secret',
      confirmVariant: 'primary',
      loading: false,
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, loading: true }));
        try {
          const res = await leadService.rotateIntegrationSecret(item.integration_id);
          const data = res.data?.data || res.data;
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, loading: false }));
          setCreatedSecretResult({
            publicKey: item.public_key,
            signingSecret: data.signingSecret,
          });
          setSavedSecretConfirmed(false);
          setWizardOpen(true);
          toast.success('Signing secret rotated successfully');
          loadData();
        } catch (err) {
          setConfirmDialog((prev) => ({ ...prev, loading: false }));
          toast.error(err.response?.data?.error?.message || 'Failed to rotate secret');
        }
      },
    });
  };

  const requestDeleteIntegration = (item) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Integration',
      message: `Are you sure you want to delete "${item.name}"? Inbound events using this public key will immediately be rejected with 401 Unauthorized.`,
      confirmText: 'Delete Integration',
      confirmVariant: 'danger',
      loading: false,
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, loading: true }));
        try {
          await leadService.deleteIntegration(item.integration_id);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false, loading: false }));
          toast.success('Integration deleted');
          loadData();
        } catch (err) {
          setConfirmDialog((prev) => ({ ...prev, loading: false }));
          toast.error(err.response?.data?.error?.message || 'Failed to delete integration');
        }
      },
    });
  };

  const handleRetryEvent = async (eventId) => {
    if (!selectedIntegration) return;
    try {
      await leadService.retryIntegrationEvent(selectedIntegration.integration_id, eventId);
      toast.success('Event retry triggered');
      const res = await leadService.getIntegrationEvents(selectedIntegration.integration_id);
      setEventsData(res.data?.data || res.data || []);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Retry failed');
    }
  };

  const copyToClipboard = (text, type) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (type === 'key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else if (type === 'secret') {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } else if (type === 'snippet') {
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    }
  };

  // Filtered & Paginated Events
  const filteredEvents = useMemo(() => {
    return eventsData.filter((evt) => {
      if (eventStatusFilter !== 'all' && evt.status !== eventStatusFilter) {
        return false;
      }
      if (eventSearch.trim()) {
        const query = eventSearch.toLowerCase();
        const msg = (evt.error_message || '').toLowerCase();
        const leadId = (evt.lead_id || '').toLowerCase();
        const payloadStr = JSON.stringify(evt.payload || '').toLowerCase();
        return msg.includes(query) || leadId.includes(query) || payloadStr.includes(query);
      }
      return true;
    });
  }, [eventsData, eventStatusFilter, eventSearch]);

  const totalEventPages = Math.ceil(filteredEvents.length / EVENTS_PER_PAGE) || 1;
  const paginatedEvents = useMemo(() => {
    const start = (eventPage - 1) * EVENTS_PER_PAGE;
    return filteredEvents.slice(start, start + EVENTS_PER_PAGE);
  }, [filteredEvents, eventPage]);

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            <CheckCircle2 size={12} /> Active
          </span>
        );
      case 'verified':
      case 'verified_untested':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
            <CheckCircle2 size={12} /> Verified
          </span>
        );
      case 'configured_untested':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            <AlertCircle size={12} /> Untested
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
            <XCircle size={12} /> Error
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-800">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Globe className="text-blue-600" size={20} />
            Lead Intake & Ingestion Integrations
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Connect external web forms, signed webhooks, and ad channels with strict server-side tenant isolation, HMAC verification, and automated routing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition text-gray-600 disabled:opacity-50"
            title="Refresh"
            aria-label="Refresh integrations list"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardOpen(true);
              setWizardStep(1);
              setCreatedSecretResult(null);
              setWizardName('');
              setWizardNameError('');
              setWizardAllowedOrigins('');
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm transition"
          >
            <Plus size={16} /> Connect Lead Source
          </button>
        </div>
      </div>

      {/* Error state with retry */}
      {fetchError && !loading && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-3 text-rose-800 text-sm">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
            <span>{fetchError}</span>
          </div>
          <button
            onClick={loadData}
            className="px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* Integrations Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse flex items-center justify-between gap-4 py-2">
                <div className="h-4 bg-gray-200 rounded w-1/4"></div>
                <div className="h-4 bg-gray-200 rounded w-1/6"></div>
                <div className="h-4 bg-gray-200 rounded w-1/6"></div>
                <div className="h-4 bg-gray-200 rounded w-1/12"></div>
              </div>
            ))}
          </div>
        ) : integrations.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Webhook className="mx-auto text-gray-300" size={40} />
            <h3 className="text-sm font-semibold text-gray-800">No Integrations Connected Yet</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Set up your website lead form snippet or an inbound webhook endpoint to automatically capture and route leads.
            </p>
            <button
              onClick={() => {
                setWizardOpen(true);
                setWizardStep(1);
                setCreatedSecretResult(null);
                setWizardName('');
                setWizardNameError('');
                setWizardAllowedOrigins('');
              }}
              className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-semibold transition"
            >
              <Plus size={14} /> Add First Integration
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" aria-label="Connected Ingestion Integrations">
              <thead className="bg-gray-50 text-xs font-semibold text-gray-600 border-b border-gray-200 uppercase tracking-wider">
                <tr>
                  <th scope="col" className="py-3 px-4">Integration / Provider</th>
                  <th scope="col" className="py-3 px-4">Public Key</th>
                  <th scope="col" className="py-3 px-4">Lead Source</th>
                  <th scope="col" className="py-3 px-4">Assignment</th>
                  <th scope="col" className="py-3 px-4">Status</th>
                  <th scope="col" className="py-3 px-4">Last Event</th>
                  <th scope="col" className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {integrations.map((item) => (
                  <tr key={item.integration_id} className="hover:bg-gray-50/70 transition">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${
                          item.provider_code === 'google_sheets'
                            ? 'bg-emerald-50 text-emerald-600'
                            : item.provider_code === 'meta_lead_ads'
                            ? 'bg-indigo-50 text-indigo-600'
                            : item.provider_code === 'google_ads'
                            ? 'bg-amber-50 text-amber-600'
                            : 'bg-blue-50 text-blue-600'
                        }`}>
                          {item.provider_code === 'website_form' ? (
                            <Globe size={16} />
                          ) : item.provider_code === 'google_sheets' ? (
                            <FileSpreadsheet size={16} />
                          ) : item.provider_code === 'meta_lead_ads' ? (
                            <Share2 size={16} />
                          ) : item.provider_code === 'google_ads' ? (
                            <Megaphone size={16} />
                          ) : (
                            <Webhook size={16} />
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-gray-900">{item.name}</div>
                          <div className="text-xs text-gray-500 capitalize">{item.provider_code?.replace(/_/g, ' ')}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-gray-700">
                      {item.public_key ? (
                        <span className="bg-gray-100 px-2 py-0.5 rounded border border-gray-200" title={item.public_key}>
                          {item.public_key.slice(0, 10)}...{item.public_key.slice(-4)}
                        </span>
                      ) : (
                        <span className="text-gray-400">Revoked</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-700">
                      {item.lead_source_name || <span className="text-gray-400 italic">Unassigned</span>}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-700">
                      <span className="capitalize font-medium">{item.assignment_mode?.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      {renderStatusBadge(item.status)}
                      {item.last_error && (
                        <div className="text-[11px] text-rose-600 mt-1 truncate max-w-xs" title={item.last_error}>
                          {item.last_error}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-500">
                      {item.last_event_at ? new Date(item.last_event_at).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenSnippet(item)}
                          className="p-1.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="Get Embed Code / Curl"
                          aria-label={`Get Embed Code for ${item.name}`}
                        >
                          <Code2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestPing(item)}
                          className="p-1.5 text-gray-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                          title="Send Test Ping"
                          aria-label={`Send Test Ping to ${item.name}`}
                        >
                          <Play size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEvents(item)}
                          className="p-1.5 text-gray-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                          title="View Event Logs"
                          aria-label={`View Event Logs for ${item.name}`}
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestRotateSecret(item)}
                          className="p-1.5 text-gray-600 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition"
                          title="Rotate Signing Secret"
                          aria-label={`Rotate Signing Secret for ${item.name}`}
                        >
                          <Key size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteIntegration(item)}
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                          title="Delete Integration"
                          aria-label={`Delete Integration ${item.name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* --- Supported Providers & Ad Channels Catalog --- */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-gray-900">Supported Ingestion Channels & Providers</h3>
          <p className="text-xs text-gray-500 mt-0.5">Platform provider catalog. Release 1 providers are ready for live ingestion; Release 2 channels are flagged Coming Soon.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {providers.map((p) => {
            const isR1 = p.is_release_1;
            const isLive = isR1 && p.enabled;
            return (
              <div
                key={p.provider_code}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  isLive ? 'border-gray-200 bg-white shadow-xs' : 'border-dashed border-gray-200 bg-gray-50/70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900 truncate">{p.name}</span>
                    {isLive ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                        Active
                      </span>
                    ) : isR1 ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 shrink-0">
                        Disabled
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                        Coming Soon • R2
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-1 capitalize">
                    {p.category?.replace(/_/g, ' ')} • Auth: {p.auth_type?.replace(/_/g, ' ')}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                  <span className="text-[11px] text-gray-400 font-mono">{p.provider_code}</span>
                  {isLive && p.provider_code !== 'csv_import' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setWizardProvider(p.provider_code);
                        setCreatedSecretResult(null);
                        setWizardName('');
                        setWizardNameError('');
                        setWizardAllowedOrigins('');
                        setWizardStep(1);
                        setWizardOpen(true);
                      }}
                      className="text-xs text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1"
                    >
                      <Plus size={12} /> Connect
                    </button>
                  ) : (
                    <span className="text-[11px] text-gray-400 italic">
                      {isLive ? 'Active' : 'Not Connected'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* --- MODAL: Wizard Stepper / Secrets Display --- */}
      {wizardOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wizard-modal-title"
        >
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 id="wizard-modal-title" className="text-lg font-bold text-gray-900">
                {createdSecretResult ? 'Integration Credentials' : 'Connect Inbound Lead Integration'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (createdSecretResult && !savedSecretConfirmed) {
                    toast.warn('Please confirm you have saved your secret before closing.');
                    return;
                  }
                  setWizardOpen(false);
                  setCreatedSecretResult(null);
                }}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Stepper Progress Header (When in Creation Wizard) */}
            {!createdSecretResult && (
              <div className="flex items-center justify-between px-2 pt-1 pb-3 border-b border-gray-100 text-xs">
                <div className={`flex items-center gap-1.5 font-semibold ${wizardStep === 1 ? 'text-blue-600' : 'text-gray-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${wizardStep === 1 ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'}`}>1</span>
                  Provider & Details
                </div>
                <div className="w-8 h-px bg-gray-200"></div>
                <div className={`flex items-center gap-1.5 font-semibold ${wizardStep === 2 ? 'text-blue-600' : 'text-gray-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${wizardStep === 2 ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'}`}>2</span>
                  Routing & Security
                </div>
                <div className="w-8 h-px bg-gray-200"></div>
                <div className={`flex items-center gap-1.5 font-semibold ${wizardStep === 3 ? 'text-blue-600' : 'text-gray-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${wizardStep === 3 ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'}`}>3</span>
                  Review & Generate
                </div>
              </div>
            )}

            {createdSecretResult ? (
              /* SECRETS ONE-TIME MODAL */
              <div className="space-y-4">
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
                  <ShieldAlert className="text-amber-600 shrink-0 mt-0.5" size={22} />
                  <div className="text-xs text-amber-900 space-y-1">
                    <div className="font-bold text-sm">Save your signing secret now</div>
                    <div>
                      For zero-knowledge security, this signing secret is encrypted with AES-256-GCM and <strong>will never be shown again in full</strong>. Copy and store it safely in your environment variables.
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="modal-public-key" className="text-xs font-semibold text-gray-700">Public Key (Permanent Identifier)</label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        id="modal-public-key"
                        type="text"
                        readOnly
                        value={createdSecretResult.publicKey || ''}
                        className="w-full text-xs font-mono bg-gray-50 border border-gray-300 rounded-lg p-2.5 text-gray-900"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(createdSecretResult.publicKey, 'key')}
                        className="p-2 border border-gray-300 rounded-lg hover:bg-gray-100 text-gray-600 transition"
                        title="Copy Public Key"
                        aria-label="Copy Public Key"
                      >
                        {copiedKey ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="modal-signing-secret" className="text-xs font-semibold text-gray-700">
                      Signing Secret <span className="text-rose-600 font-bold">(One-Time Display)</span>
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        id="modal-signing-secret"
                        type="text"
                        readOnly
                        value={createdSecretResult.signingSecret || ''}
                        className="w-full text-xs font-mono bg-emerald-50/70 border border-emerald-300 rounded-lg p-2.5 text-emerald-900 font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(createdSecretResult.signingSecret, 'secret')}
                        className="p-2 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition"
                        title="Copy Secret"
                        aria-label="Copy Signing Secret"
                      >
                        {copiedSecret ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mandatory confirmation checkbox */}
                <div className="pt-2 border-t border-gray-100">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-gray-700 select-none">
                    <input
                      type="checkbox"
                      checked={savedSecretConfirmed}
                      onChange={(e) => setSavedSecretConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>
                      I have copied and safely stored the signing secret. I understand it cannot be recovered.
                    </span>
                  </label>
                </div>

                {/* Send Test Row for immediate verification & activation */}
                <div className="pt-3 pb-1 border-t border-gray-100 flex items-center justify-between gap-3 bg-gray-50/70 p-3 rounded-xl border">
                  <div>
                    {testRowResult ? (
                      <div className={`text-xs flex items-center gap-1.5 font-medium ${testRowResult.success ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {testRowResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        {testRowResult.message}
                      </div>
                    ) : (
                      <div className="text-[11px] text-gray-500">
                        Status is <span className="font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Configured (Untested)</span>. Click below to verify HMAC intake and promote to <span className="font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">Active</span>.
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    id="btn-send-test-row"
                    disabled={sendingTestRow}
                    onClick={handleSendTestRow}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    {sendingTestRow ? (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                    ) : (
                      <Play size={13} />
                    )}
                    {sendingTestRow ? 'Sending...' : 'Send Test Row'}
                  </button>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={!savedSecretConfirmed}
                    onClick={() => {
                      setWizardOpen(false);
                      setCreatedSecretResult(null);
                      setSavedSecretConfirmed(false);
                      loadData();
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    I Have Saved It
                  </button>
                </div>
              </div>
            ) : (
              /* MULTI-STEP CREATION WIZARD */
              <div className="space-y-4">
                {wizardStep === 1 && (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-semibold text-gray-700">Select Provider</label>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-1.5">
                        <button
                          type="button"
                          onClick={() => setWizardProvider('website_form')}
                          className={`p-3 text-left border rounded-xl flex items-start gap-3 transition ${
                            wizardProvider === 'website_form'
                              ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <Globe size={20} className={wizardProvider === 'website_form' ? 'text-blue-600' : 'text-gray-400'} />
                          <div>
                            <div className="text-xs font-bold text-gray-900">Website Lead Form</div>
                            <div className="text-[11px] text-gray-500 mt-0.5">Embed on WordPress, Webflow, React, HTML</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setWizardProvider('webhook')}
                          className={`p-3 text-left border rounded-xl flex items-start gap-3 transition ${
                            wizardProvider === 'webhook'
                              ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <Webhook size={20} className={wizardProvider === 'webhook' ? 'text-blue-600' : 'text-gray-400'} />
                          <div>
                            <div className="text-xs font-bold text-gray-900">Signed Webhook</div>
                            <div className="text-[11px] text-gray-500 mt-0.5">HMAC-SHA256 authenticated JSON webhook</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setWizardProvider('google_sheets')}
                          className={`p-3 text-left border rounded-xl flex items-start gap-3 transition ${
                            wizardProvider === 'google_sheets'
                              ? 'border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <FileSpreadsheet size={20} className={wizardProvider === 'google_sheets' ? 'text-emerald-600' : 'text-gray-400'} />
                          <div>
                            <div className="text-xs font-bold text-gray-900">Google Sheets</div>
                            <div className="text-[11px] text-gray-500 mt-0.5">Real-time sync via Apps Script or OAuth</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          id="btn-provider-meta-lead-ads"
                          onClick={() => setWizardProvider('meta_lead_ads')}
                          className={`p-3 text-left border rounded-xl flex items-start gap-3 transition ${
                            wizardProvider === 'meta_lead_ads'
                              ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <Share2 size={20} className={wizardProvider === 'meta_lead_ads' ? 'text-indigo-600' : 'text-gray-400'} />
                          <div>
                            <div className="text-xs font-bold text-gray-900">Meta Lead Ads</div>
                            <div className="text-[11px] text-gray-500 mt-0.5">Facebook & Instagram instant lead form ingestion</div>
                          </div>
                        </button>

                        <button
                          type="button"
                          id="btn-provider-google-ads"
                          onClick={() => setWizardProvider('google_ads')}
                          className={`p-3 text-left border rounded-xl flex items-start gap-3 transition ${
                            wizardProvider === 'google_ads'
                              ? 'border-amber-600 bg-amber-50/50 ring-2 ring-amber-600/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <Megaphone size={20} className={wizardProvider === 'google_ads' ? 'text-amber-600' : 'text-gray-400'} />
                          <div>
                            <div className="text-xs font-bold text-gray-900">Google Ads</div>
                            <div className="text-[11px] text-gray-500 mt-0.5">Google Ads lead form extensions webhook delivery</div>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="wizard-name" className="text-xs font-semibold text-gray-700">
                        Integration Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="wizard-name"
                        type="text"
                        required
                        placeholder="e.g. Marketing Website Contact Form"
                        value={wizardName}
                        onChange={(e) => {
                          setWizardName(e.target.value);
                          if (e.target.value.trim()) setWizardNameError('');
                        }}
                        className={`w-full mt-1 border rounded-lg p-2.5 text-xs text-gray-900 focus:ring-2 focus:outline-none ${
                          wizardNameError ? 'border-rose-500 focus:ring-rose-200' : 'border-gray-300 focus:ring-blue-600/20 focus:border-blue-600'
                        }`}
                      />
                      {wizardNameError && (
                        <p className="text-[11px] text-rose-500 mt-1">{wizardNameError}</p>
                      )}
                    </div>
                  </div>
                )}

                {wizardStep === 2 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="wizard-source" className="text-xs font-semibold text-gray-700">Link to Lead Source</label>
                        <select
                          id="wizard-source"
                          value={wizardSourceId}
                          onChange={(e) => setWizardSourceId(e.target.value)}
                          className="w-full mt-1 border border-gray-300 rounded-lg p-2.5 text-xs text-gray-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        >
                          <option value="">Default Source</option>
                          {leadSources.map((s) => (
                            <option key={s.lead_source_id || s.id} value={s.lead_source_id || s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="wizard-assignment" className="text-xs font-semibold text-gray-700">Assignment Mode</label>
                        <select
                          id="wizard-assignment"
                          value={wizardAssignmentMode}
                          onChange={(e) => setWizardAssignmentMode(e.target.value)}
                          className="w-full mt-1 border border-gray-300 rounded-lg p-2.5 text-xs text-gray-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        >
                          <option value="manual">Manual (Unassigned)</option>
                          <option value="round_robin">Round Robin Auto-Assignment</option>
                        </select>
                      </div>
                    </div>

                    {wizardProvider === 'website_form' && (
                      <div>
                        <label htmlFor="wizard-origins" className="text-xs font-semibold text-gray-700">Allowed Origins (CORS Domains)</label>
                        <input
                          id="wizard-origins"
                          type="text"
                          placeholder="https://example.com, https://app.example.com (or empty for any)"
                          value={wizardAllowedOrigins}
                          onChange={(e) => setWizardAllowedOrigins(e.target.value)}
                          className="w-full mt-1 border border-gray-300 rounded-lg p-2.5 text-xs text-gray-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                        <p className="text-[11px] text-gray-500 mt-1">
                          Enforce origin check on browser form submissions. Separate multiple with commas.
                        </p>
                      </div>
                    )}

                    {wizardProvider === 'google_sheets' && (
                      <div className="space-y-3 pt-2 border-t border-gray-100">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-xs font-semibold text-gray-800">Sheet Header-to-Field Mapping</div>
                            <div className="text-[11px] text-gray-500">Specify your column headers and map them to CRM lead fields.</div>
                          </div>
                          <button
                            type="button"
                            id="btn-auto-suggest-mapping"
                            disabled={autoSuggesting}
                            onClick={handleAutoSuggestMapping}
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-medium transition flex items-center gap-1 disabled:opacity-50"
                          >
                            <Sparkles size={13} className={autoSuggesting ? 'animate-spin' : ''} />
                            {autoSuggesting ? 'Auto-suggesting...' : 'Auto-Suggest Mapping'}
                          </button>
                        </div>

                        <div>
                          <label htmlFor="sheet-headers-input" className="text-[11px] font-semibold text-gray-700">Sheet Column Headers (comma-separated)</label>
                          <input
                            id="sheet-headers-input"
                            type="text"
                            value={sheetHeadersInput}
                            onChange={(e) => setSheetHeadersInput(e.target.value)}
                            placeholder="e.g. Full Name, Email, Phone, Company, Notes"
                            className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs text-gray-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                          />
                        </div>

                        {/* Error state */}
                        {autoSuggestError && (
                          <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                            <AlertCircle size={14} className="shrink-0" />
                            {autoSuggestError}
                          </div>
                        )}

                        {/* Loading state */}
                        {autoSuggesting ? (
                          <div className="p-4 bg-gray-50 border border-dashed rounded-lg text-center text-xs text-gray-500 flex items-center justify-center gap-2">
                            <RefreshCw size={14} className="animate-spin text-blue-600" />
                            Analyzing column headers and matching CRM fields...
                          </div>
                        ) : sheetFieldMapping.length === 0 ? (
                          /* Empty state */
                          <div className="p-4 bg-gray-50 border border-dashed rounded-lg text-center text-xs text-gray-500">
                            No column headers mapped yet. Click "Auto-Suggest Mapping" above or add a row.
                          </div>
                        ) : (
                          /* Mapping rows */
                          <div className="space-y-1.5 max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-2 bg-gray-50/50">
                            <div className="grid grid-cols-12 gap-2 text-[10px] font-bold text-gray-500 uppercase px-1 pb-1 border-b">
                              <span className="col-span-6">Google Sheet Header</span>
                              <span className="col-span-5">Mapped CRM Field</span>
                              <span className="col-span-1 text-center">Del</span>
                            </div>
                            {sheetFieldMapping.map((item, idx) => (
                              <div key={idx} className="grid grid-cols-12 gap-2 items-center px-1">
                                <input
                                  type="text"
                                  value={item.header}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSheetFieldMapping((prev) => prev.map((m, i) => i === idx ? { ...m, header: val } : m));
                                  }}
                                  className="col-span-6 border border-gray-300 rounded p-1.5 text-xs bg-white"
                                  placeholder="Sheet Column"
                                />
                                <select
                                  value={item.fieldKey}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSheetFieldMapping((prev) => prev.map((m, i) => i === idx ? { ...m, fieldKey: val } : m));
                                  }}
                                  className="col-span-5 border border-gray-300 rounded p-1.5 text-xs bg-white"
                                >
                                  <option value="">-- Ignore Column --</option>
                                  <option value="name">Name / Full Name</option>
                                  <option value="email">Email</option>
                                  <option value="phone">Phone</option>
                                  <option value="company_name">Company Name</option>
                                  <option value="job_title">Job Title</option>
                                  <option value="notes">Notes / Message</option>
                                  <option value="estimated_value">Deal Value</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => setSheetFieldMapping((prev) => prev.filter((_, i) => i !== idx))}
                                  className="col-span-1 text-gray-400 hover:text-rose-600 flex justify-center"
                                  title="Remove mapping"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex justify-between items-center pt-1">
                          <button
                            type="button"
                            onClick={() => setSheetFieldMapping((prev) => [...prev, { header: '', fieldKey: '' }])}
                            className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                          >
                            <Plus size={13} /> Add Mapping Row
                          </button>
                          <span className="text-[11px] text-gray-500">
                            {sheetFieldMapping.filter((m) => m.header && m.fieldKey).length} active field mapping(s)
                          </span>
                        </div>
                      </div>
                    )}

                    {wizardProvider === 'meta_lead_ads' && (
                      <div className="space-y-3 pt-2 border-t border-gray-100">
                        <div className="text-xs font-semibold text-gray-800">Meta Page & Webhook Configuration</div>
                        <div className="text-[11px] text-gray-500">
                          Connect your Facebook / Instagram Business Page to receive leads via the Meta Graph API.
                        </div>

                        <div>
                          <label htmlFor="meta-page-id" className="text-[11px] font-semibold text-gray-700">Facebook Page ID</label>
                          <input
                            id="meta-page-id"
                            type="text"
                            value={wizardMetaPageId}
                            onChange={(e) => setWizardMetaPageId(e.target.value)}
                            placeholder="e.g. 104928104829102"
                            className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs text-gray-900 focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 font-mono"
                          />
                        </div>

                        <div>
                          <label htmlFor="meta-page-token" className="text-[11px] font-semibold text-gray-700">Page Access Token (Encrypted at rest)</label>
                          <input
                            id="meta-page-token"
                            type="password"
                            value={wizardMetaPageToken}
                            onChange={(e) => setWizardMetaPageToken(e.target.value)}
                            placeholder="EAAB..."
                            className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs text-gray-900 focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 font-mono"
                          />
                          <p className="text-[10px] text-gray-500 mt-1">Requires scopes: leads_retrieval, pages_manage_metadata, pages_show_list.</p>
                        </div>
                      </div>
                    )}

                    {wizardProvider === 'google_ads' && (
                      <div className="space-y-3 pt-2 border-t border-gray-100">
                        <div className="text-xs font-semibold text-gray-800">Google Ads Webhook Configuration</div>
                        <div className="text-[11px] text-gray-500">
                          Google Ads lead form extensions send real-time submissions directly to your integration webhook endpoint.
                        </div>

                        <div>
                          <label htmlFor="google-ads-key" className="text-[11px] font-semibold text-gray-700">Google Key (Optional custom key)</label>
                          <input
                            id="google-ads-key"
                            type="text"
                            value={wizardGoogleKey}
                            onChange={(e) => setWizardGoogleKey(e.target.value)}
                            placeholder="Leave blank to automatically generate secure key"
                            className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs text-gray-900 focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 font-mono"
                          />
                          <p className="text-[10px] text-gray-500 mt-1">
                            Paste this key into your Google Ads Lead Form extension "Key" setting.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {wizardStep === 3 && (
                  <div className="space-y-3 bg-gray-50 p-4 rounded-xl border border-gray-200 text-xs">
                    <h4 className="font-bold text-gray-900">Summary & Confirmation</h4>
                    <div className="grid grid-cols-2 gap-2 text-gray-600">
                      <div><span className="font-semibold text-gray-800">Provider:</span> {
                        wizardProvider === 'website_form'
                          ? 'Website Form'
                          : wizardProvider === 'google_sheets'
                          ? 'Google Sheets'
                          : wizardProvider === 'meta_lead_ads'
                          ? 'Meta Lead Ads'
                          : wizardProvider === 'google_ads'
                          ? 'Google Ads'
                          : 'Signed Webhook'
                      }</div>
                      <div><span className="font-semibold text-gray-800">Name:</span> {wizardName}</div>
                      <div><span className="font-semibold text-gray-800">Assignment:</span> {wizardAssignmentMode}</div>
                      <div><span className="font-semibold text-gray-800">Origins:</span> {wizardAllowedOrigins || 'Any'}</div>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-2">
                      Clicking Create will generate an isolated Public Key and an encrypted HMAC Signing Secret.
                    </p>
                  </div>
                )}

                {/* Stepper Footer Controls */}
                <div className="flex justify-between items-center pt-3 border-t">
                  {wizardStep > 1 ? (
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => s - 1)}
                      className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition"
                    >
                      Back
                    </button>
                  ) : (
                    <div></div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setWizardOpen(false)}
                      className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 transition"
                    >
                      Cancel
                    </button>

                    {wizardStep < 3 ? (
                      <button
                        type="button"
                        onClick={handleNextStep}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5"
                      >
                        Next <ArrowRight size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleCreateIntegration}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {submitting && (
                          <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                          </svg>
                        )}
                        {submitting ? 'Generating...' : 'Create Integration'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- MODAL: Snippet / Embed Code --- */}
      {snippetModalOpen && snippetData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snippet-modal-title"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 id="snippet-modal-title" className="text-lg font-bold text-gray-900">Integration Embed Snippet</h3>
                <p className="text-xs text-gray-500 mt-0.5">Copy and paste this code to begin receiving live leads.</p>
              </div>
              <button
                type="button"
                onClick={() => setSnippetModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                aria-label="Close snippet modal"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label htmlFor="snippet-endpoint" className="text-xs font-semibold text-gray-700">Endpoint URL</label>
              <input
                id="snippet-endpoint"
                type="text"
                readOnly
                value={snippetData.endpointUrl || ''}
                className="w-full mt-1 text-xs font-mono bg-gray-50 border border-gray-300 rounded-lg p-2 text-gray-800"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700">
                  {snippetData.providerCode === 'website_form'
                    ? 'HTML Form Code'
                    : snippetData.providerCode === 'google_sheets'
                    ? 'Google Apps Script Sync Code'
                    : snippetData.providerCode === 'meta_lead_ads'
                    ? 'Meta Webhook Instructions'
                    : snippetData.providerCode === 'google_ads'
                    ? 'Google Ads Webhook Configuration'
                    : 'Curl Inbound Request Example'}
                </label>
                <button
                  type="button"
                  onClick={() => copyToClipboard(snippetData.snippet, 'snippet')}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
                >
                  {copiedSnippet ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  {copiedSnippet ? 'Copied' : 'Copy Code'}
                </button>
              </div>
              <pre className="mt-1 text-xs font-mono bg-gray-900 text-gray-100 p-3.5 rounded-xl overflow-x-auto max-h-64 border border-gray-800">
                {snippetData.snippet}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSnippetModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL: Event History with Filtering, Pagination & Slide-Over Detail Drawer --- */}
      {eventsModalOpen && selectedIntegration && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="events-modal-title"
        >
          <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl p-6 space-y-4 max-h-[90vh] flex flex-col relative overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 id="events-modal-title" className="text-lg font-bold text-gray-900">
                  Event History: {selectedIntegration.name}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Audit log of all inbound requests, signatures, and idempotency status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEventsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                aria-label="Close event history modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search errors, lead IDs, payloads..."
                  value={eventSearch}
                  onChange={(e) => {
                    setEventSearch(e.target.value);
                    setEventPage(1);
                  }}
                  className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Filter size={14} className="text-gray-400" />
                <select
                  value={eventStatusFilter}
                  onChange={(e) => {
                    setEventStatusFilter(e.target.value);
                    setEventPage(1);
                  }}
                  className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-gray-700 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="all">All Statuses ({eventsData.length})</option>
                  <option value="processed">Processed (Success)</option>
                  <option value="ignored_duplicate">Ignored Duplicate</option>
                  <option value="validation_failed">Validation Failed</option>
                  <option value="error">Error</option>
                </select>
              </div>
            </div>

            {/* Event Table */}
            <div className="flex-1 overflow-y-auto min-h-[280px]">
              {eventsLoading ? (
                <div className="p-8 text-center text-gray-400 text-sm">Loading event history...</div>
              ) : paginatedEvents.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">
                  {eventsData.length === 0 ? 'No events logged yet for this integration.' : 'No events match the current filter.'}
                </div>
              ) : (
                <table className="w-full text-left text-xs" aria-label="Event logs table">
                  <thead className="bg-gray-50 text-gray-600 border-b">
                    <tr>
                      <th scope="col" className="p-2.5">Timestamp</th>
                      <th scope="col" className="p-2.5">Status</th>
                      <th scope="col" className="p-2.5">Signature</th>
                      <th scope="col" className="p-2.5">Details</th>
                      <th scope="col" className="p-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paginatedEvents.map((evt) => (
                      <tr
                        key={evt.event_id}
                        className="hover:bg-blue-50/40 cursor-pointer transition"
                        onClick={() => setSelectedEventDetail(evt)}
                      >
                        <td className="p-2.5 text-gray-500 font-mono">
                          {new Date(evt.created_at).toLocaleString()}
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              evt.status === 'processed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : evt.status === 'ignored_duplicate'
                                ? 'bg-gray-100 text-gray-700'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {evt.status}
                          </span>
                        </td>
                        <td className="p-2.5">
                          {evt.signature_valid ? (
                            <span className="text-emerald-600 font-semibold">Valid</span>
                          ) : (
                            <span className="text-rose-600 font-semibold">Invalid / N/A</span>
                          )}
                        </td>
                        <td className="p-2.5 max-w-xs truncate text-gray-600" title={evt.error_message || ''}>
                          {evt.error_message || (evt.lead_id ? `Lead ID: ${evt.lead_id}` : '-')}
                        </td>
                        <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedEventDetail(evt)}
                              className="px-2 py-1 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded text-[11px] font-medium transition"
                            >
                              Detail
                            </button>
                            {evt.status !== 'processed' && evt.status !== 'ignored_duplicate' && (
                              <button
                                type="button"
                                onClick={() => handleRetryEvent(evt.event_id)}
                                className="px-2 py-1 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded text-[11px] font-medium transition"
                              >
                                Retry
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pagination Controls */}
            {totalEventPages > 1 && (
              <div className="flex items-center justify-between border-t pt-3 text-xs text-gray-500">
                <div>
                  Showing {(eventPage - 1) * EVENTS_PER_PAGE + 1} to {Math.min(eventPage * EVENTS_PER_PAGE, filteredEvents.length)} of {filteredEvents.length} events
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={eventPage <= 1}
                    onClick={() => setEventPage((p) => Math.max(1, p - 1))}
                    className="px-2 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <ChevronLeft size={14} /> Prev
                  </button>
                  <span className="font-semibold text-gray-700">
                    {eventPage} / {totalEventPages}
                  </span>
                  <button
                    type="button"
                    disabled={eventPage >= totalEventPages}
                    onClick={() => setEventPage((p) => Math.min(totalEventPages, p + 1))}
                    className="px-2 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* Detail Drawer (Slide-Over Panel on right side of modal) */}
            {selectedEventDetail && (
              <div
                className="absolute inset-y-0 right-0 w-full sm:w-96 bg-white border-l border-gray-200 shadow-2xl p-5 flex flex-col z-20 animate-in slide-in-from-right duration-200"
                role="region"
                aria-label="Event Detail Drawer"
              >
                <div className="flex items-center justify-between border-b pb-3">
                  <h4 className="font-bold text-gray-900 text-sm">Event Detail</h4>
                  <button
                    type="button"
                    onClick={() => setSelectedEventDetail(null)}
                    className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
                    aria-label="Close detail drawer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto py-3 space-y-3 text-xs">
                  <div>
                    <span className="font-semibold text-gray-700">Event ID:</span>
                    <div className="font-mono text-gray-500 break-all">{selectedEventDetail.event_id}</div>
                  </div>
                  <div>
                    <span className="font-semibold text-gray-700">Timestamp:</span>
                    <div className="text-gray-600">{new Date(selectedEventDetail.created_at).toLocaleString()}</div>
                  </div>
                  <div>
                    <span className="font-semibold text-gray-700">Status:</span>
                    <div className="mt-0.5">{renderStatusBadge(selectedEventDetail.status)}</div>
                  </div>
                  {selectedEventDetail.lead_id && (
                    <div>
                      <span className="font-semibold text-gray-700">Generated Lead ID:</span>
                      <div className="font-mono text-blue-600 break-all">{selectedEventDetail.lead_id}</div>
                    </div>
                  )}
                  {selectedEventDetail.error_message && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800">
                      <span className="font-bold">Error:</span> {selectedEventDetail.error_message}
                    </div>
                  )}

                  <div>
                    <span className="font-semibold text-gray-700">Inbound Payload:</span>
                    <pre className="mt-1 p-2.5 bg-gray-900 text-gray-100 rounded-lg font-mono text-[11px] overflow-x-auto max-h-56">
                      {JSON.stringify(selectedEventDetail.payload || {}, null, 2)}
                    </pre>
                  </div>
                </div>

                <div className="pt-3 border-t flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedEventDetail(null)}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-semibold transition"
                  >
                    Close Drawer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- Accessible Confirm Dialog for Destructive Actions --- */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        confirmVariant={confirmDialog.confirmVariant}
        loading={confirmDialog.loading}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
