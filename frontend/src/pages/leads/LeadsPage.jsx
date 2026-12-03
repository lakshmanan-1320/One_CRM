import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import ConfirmDialog from './components/ConfirmDialog';
import LeadRulesTab from './components/LeadRulesTab';
import LeadSourcesTab from './components/LeadSourcesTab';

const IntegrationsTab = lazy(() => import('./components/IntegrationsTab'));
import MyFollowUpsPanel from './components/MyFollowUpsPanel';
import RecycleBinModal from './components/RecycleBinModal';
import BulkAssignModal from './components/BulkAssignModal';
import TeamProgressView from './components/TeamProgressView';
const LeadFormTab = lazy(() => import('./components/LeadFormTab'));
const CsvImportWizardModal = lazy(() => import('./components/CsvImportWizardModal'));

function TabLoadingFallback() {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-8 space-y-4 animate-pulse">
      <div className="h-5 bg-gray-200 rounded w-1/3"></div>
      <div className="h-4 bg-gray-200 rounded w-1/2"></div>
      <div className="h-40 bg-gray-100 rounded-xl"></div>
    </div>
  );
}
import {
  Users, UserCheck, ArrowRightLeft, UserPlus, Filter,
  Search, RefreshCw, Upload, AlertCircle, CheckCircle2, XCircle,
  Building2, Briefcase, Mail, Phone, Calendar, Clock, ChevronDown,
  Edit2, Trash2, Check, X, ShieldAlert, Sparkles, Layers, Sliders, ChevronLeft, ChevronRight,
  MessageSquareText, Activity, ArrowUp, ArrowDown, Lock, Eye, Plus, DollarSign
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../../utils/currentUser';
import { usePermissions } from '../../hooks/usePermissions';
import leadService from '../../services/leadService';
import SendSmsDialog from '../../features/sms/components/SendSmsDialog';
import CallLeadButton from '../../features/calling/components/CallLeadButton';
import AutoDialerDialog from '../../features/calling/components/AutoDialerDialog';
import { useCallingStore } from '../../features/calling/store/useCallingStore';
import SendBulkSmsDialog from '../../features/sms/components/SendBulkSmsDialog';
import { useSmsStore } from '../../features/sms/store/useSmsStore';
import SendBulkMailDialog from '../../features/mail/SendBulkMailDialog';
import SendBulkWhatsAppDialog from '../../features/mail/SendBulkWhatsAppDialog';

const DEFAULT_STATUS_OPTIONS = [
  { value: 'new', label: 'New', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  { value: 'assigned', label: 'Assigned', color: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: 'contacted', label: 'Contacted', color: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
  { value: 'qualified', label: 'Qualified', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'nurturing', label: 'Nurturing', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  { value: 'converted', label: 'Converted', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'lost', label: 'Lost', color: 'bg-rose-100 text-rose-800 border-rose-200' },
  { value: 'disqualified', label: 'Disqualified', color: 'bg-gray-100 text-gray-800 border-gray-200' },
];

const emptyLead = {
  name: '',
  email: '',
  phone: '',
  businessType: 'B2C',
  companyName: '',
  jobTitle: '',
  sourceId: '',
  leadTypeId: '',
  status: 'new',
  nextFollowUpAt: '',
  notes: '',
};

export function getCurrencySymbol(currencyCode) {
  if (!currencyCode) return '';
  try {
    const parts = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    const symbolPart = parts.find((p) => p.type === 'currency');
    return symbolPart ? symbolPart.value : currencyCode;
  } catch (err) {
    return currencyCode;
  }
}

export default function LeadsPage() {
  const { user, panel } = useAuth();
  const currentUserId = getCurrentUserId(user);
  const { hasPermission, isClientAdmin } = usePermissions();

  // Tenant database permissions. Client admins retain the admin bypass used by staging.
  const canAssign = isClientAdmin || hasPermission('leads.assign');
  const canConvert = isClientAdmin || hasPermission('leads.convert');
  const canManageSources = isClientAdmin || hasPermission('leads.manage_sources');
  const canManageRules = isClientAdmin || hasPermission('leads.manage_rules');
  const canManageForms = isClientAdmin || hasPermission('leads.manage_forms');
  const canManageIntegrations = isClientAdmin || hasPermission('leads.manage_integrations');
  const canImport = isClientAdmin || hasPermission('leads.import') || hasPermission('leads.assign');
  const canExport = isClientAdmin || hasPermission('leads.export');
  const canRecycleBin = isClientAdmin || hasPermission('leads.recycle_bin');
  const [recycleBinOpen, setRecycleBinOpen] = useState(false);
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);

  // SMS and calling features from staging.
  const smsStatus = useSmsStore((state) => state.status);
  const fetchSmsStatus = useSmsStore((state) => state.fetchStatus);
  const [smsLead, setSmsLead] = useState(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState(new Set());
  const [bulkSmsOpen, setBulkSmsOpen] = useState(false);
  const [bulkMailOpen, setBulkMailOpen] = useState(false);
  const [bulkWhatsAppOpen, setBulkWhatsAppOpen] = useState(false);
  const [autoDialerOpen, setAutoDialerOpen] = useState(false);
  const canCall = useCallingStore((state) => state.status?.canCall);

  const toggleSelectLead = (leadId) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedLeadIds.size === leads.length && leads.length > 0) {
      setSelectedLeadIds(new Set());
    } else {
      setSelectedLeadIds(new Set(leads.map((l) => l.lead_id || l.id)));
    }
  };

  useEffect(() => { fetchSmsStatus({ force: true }); }, [fetchSmsStatus]);

  const isEmployee = !canAssign && !canConvert && panel === 'employee';




  // Navigation tabs
  // Navigation tabs
  const [searchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');

const tabMap = {
  'all-leads': 'all',
  'my-leads': 'my',
  'team-leads': 'team',
  'unassigned-leads': 'unassigned',
  'lead-sources': 'sources',
  'round-robin-rules': 'rules',
  'lead-form': 'form',
  integrations: 'integrations',

  // Lead Conversion uses the existing Leads Management workspace
  'lead-conversion': 'all',
};

  const [activeTab, setActiveTab] = useState(
    tabMap[urlTab] || urlTab || 'all'
  );

  useEffect(() => {
    setActiveTab(tabMap[urlTab] || urlTab || 'all');
  }, [urlTab]);
  const [leadMeta, setLeadMeta] = useState(null);

  // Dynamic statuses with fallback defaults
  const STATUS_OPTIONS = Array.isArray(leadMeta?.statuses)
    && leadMeta.statuses.length > 0
    ? leadMeta.statuses
    : DEFAULT_STATUS_OPTIONS;

  // Data states
  const [leads, setLeads] = useState([]);
  const [totalLeads, setTotalLeads] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [loading, setLoading] = useState(true);
  const [schemaError, setSchemaError] = useState(null);

  // Metadata states
  const [metrics, setMetrics] = useState(null);
  const [sources, setSources] = useState([]);
  const [leadTypes, setLeadTypes] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const selfAssignees = currentUserOnly(assignees, user);
  const [rules, setRules] = useState([]);
  const [formSchema, setFormSchema] = useState([]);
  const [canCustomizeForm, setCanCustomizeForm] = useState(false);
  // Currency resolution: 1. field.config.currency_code -> 2. tenant_settings lead_form_settings.currency_code -> 3. NO symbol (null)
  const [leadFormCurrencyCode, setLeadFormCurrencyCode] = useState(null);



  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [businessTypeFilter, setBusinessTypeFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState(emptyLead);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(null);

  // Assignment Modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [leadToAssign, setLeadToAssign] = useState(null);
  const [assignReason, setAssignReason] = useState('');


// Conversion Modal
const [convertModalOpen, setConvertModalOpen] = useState(false);
const [leadToConvert, setLeadToConvert] = useState(null);
const [convertCompanyName, setConvertCompanyName] = useState('');
const [convertDealName, setConvertDealName] = useState('');
const [convertDealAmount, setConvertDealAmount] = useState('');
const [createAccount, setCreateAccount] = useState(false);

  // Reason Modal (for status change to lost or disqualified)
  const [reasonModalOpen, setReasonModalOpen] = useState(false);
  const [pendingStatusLead, setPendingStatusLead] = useState(null);
  const [pendingTargetStatus, setPendingTargetStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');

  // CSV Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Destructive Delete Confirmation Dialog
  const [deleteConfirm, setDeleteConfirm] = useState({
    isOpen: false,
    lead: null,
    loading: false,
  });

  // Keyboard accessibility: Escape key closes top modals
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (createModalOpen) setCreateModalOpen(false);
        else if (assignModalOpen) setAssignModalOpen(false);
        else if (convertModalOpen) setConvertModalOpen(false);
        else if (reasonModalOpen) setReasonModalOpen(false);
        else if (importModalOpen) setImportModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createModalOpen, assignModalOpen, convertModalOpen, reasonModalOpen, importModalOpen]);

  // Load Metadata (Sources, Types, Assignees, Rules, Metrics)
  const loadMetadata = useCallback(async () => {
    try {
      const [metricsRes, sourcesRes, typesRes] = await Promise.all([
        leadService.getMetrics().catch(() => ({ data: { data: null } })),
        leadService.getSources().catch(() => ({ data: { data: [] } })),
        leadService.getLeadTypes().catch(() => ({ data: { data: [] } }))
      ]);

      if (metricsRes.data?.data) setMetrics(metricsRes.data.data);
      if (sourcesRes.data?.data) setSources(sourcesRes.data.data);
      if (typesRes.data?.data) setLeadTypes(typesRes.data.data);
      const schemaRes = await leadService.getFormSchema().catch(() => ({ data: { data: { fields: [] } } }));
      if (schemaRes.data?.data) {
        setFormSchema(schemaRes.data.data.fields || []);
        setCanCustomizeForm(Boolean(schemaRes.data.data.can_customize_lead_form));
        setLeadFormCurrencyCode(schemaRes.data.data.currency_code || null);
      }

      if (canAssign) {
        const assigneesRes = await leadService.getEligibleAssignees().catch(() => ({ data: { data: [] } }));
        if (assigneesRes.data?.data) setAssignees(assigneesRes.data.data);
      }

      if (canManageRules) {
        const rulesRes = await leadService.getAssignmentRules().catch(() => ({ data: { data: [] } }));
        if (rulesRes.data?.data) setRules(rulesRes.data.data);
      }
    } catch (err) {
      console.warn('Metadata loading partial failure:', err.message);
    }
  }, [canAssign, canManageRules]);

  // Load Leads list
  const loadLeads = useCallback(async () => {
    setLoading(true);
    setSchemaError(null);
    try {
      const params = {
        page,
        limit,
        search: searchTerm.trim() || undefined,
        status: statusFilter || undefined,
        businessType: businessTypeFilter || undefined,
        sourceId: sourceFilter || undefined,
      };

      if (activeTab === 'my') {
        params.ownerUserId = user?.user_id || user?.id;
      } else if (activeTab === 'unassigned') {
        params.unassignedOnly = true;
      }

      const res = await leadService.getLeads(params);
      const data = res.data?.data || res.data;

      if (Array.isArray(data)) {
        setLeads(data);
        setTotalLeads(data.length);
        setTotalPages(1);
      } else if (data?.leads) {
        setLeads(data.leads);
        setTotalLeads(data.total || data.leads.length);
        setTotalPages(data.totalPages || 1);
        if (data.schemaUpgraded === false) {
          setSchemaError('Notice: This tenant database is running legacy schema. Advanced fields and filters will become active once migration 041 is applied.');
        }
      }
    } catch (err) {
      const errCode = err.response?.data?.error?.code;
      if (errCode === 'TENANT_SCHEMA_UPGRADE_REQUIRED') {
        setSchemaError(err.response?.data?.error?.message || 'Tenant database requires migration 041.');
      } else {
        toast.error(err.response?.data?.error?.message || 'Failed to load leads.');
      }
    } finally {
      setLoading(false);
    }
  }, [page, limit, searchTerm, statusFilter, businessTypeFilter, sourceFilter, activeTab, user]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (activeTab === 'all' || activeTab === 'my' || activeTab === 'unassigned') {
      loadLeads();
    }
  }, [loadLeads, activeTab]);



  // Live duplicate check on create/edit form
  useEffect(() => {
    if (!createModalOpen) {
      setDuplicateWarning(null);
      return;
    }
    const email = form.email?.trim();
    const phone = form.phone?.trim();
    if (!email && !phone) {
      setDuplicateWarning(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await leadService.checkDuplicates({
          email: email || undefined,
          phone: phone || undefined,
          excludeLeadId: editingLead?.lead_id || undefined
        });
        const dupData = res.data?.data;
        if (dupData?.hasDuplicates && dupData.matches?.length > 0) {
          setDuplicateWarning(dupData.matches[0]);
        } else {
          setDuplicateWarning(null);
        }
      } catch (e) {
        // Silently skip duplicate check errors
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [form.email, form.phone, createModalOpen, editingLead]);

  // Handle Form Input Change
  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // Open Create Drawer
  const openCreateModal = () => {
    setEditingLead(null);
    setForm({ ...emptyLead, customFields: {} });
    setDuplicateWarning(null);
    setCreateModalOpen(true);
  };

  // Open Edit Drawer
  const openEditModal = (lead) => {
    setEditingLead(lead);
    setForm({
      name: lead.name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      businessType: lead.business_type || 'B2C',
      companyName: lead.company_name || '',
      jobTitle: lead.job_title || '',
      sourceId: lead.source_id || '',
      leadTypeId: lead.lead_type_id || '',
      status: lead.status || 'new',
      nextFollowUpAt: lead.next_follow_up_at ? lead.next_follow_up_at.slice(0, 16) : '',
      notes: lead.notes || '',
      customFields: lead.custom_fields || {},
    });
    setDuplicateWarning(null);
    setCreateModalOpen(true);
  };

  // Save Lead (Create or Edit)
  const handleSaveLead = async (e) => {
    e.preventDefault();
    if (form.businessType === 'B2B' && !form.companyName?.trim()) {
      toast.error('Company name is required for B2B leads.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        email: form.email?.trim() || null,
        phone: form.phone?.trim() || null,
        sourceId: form.sourceId || null,
        leadTypeId: form.leadTypeId || null,
        nextFollowUpAt: form.nextFollowUpAt ? new Date(form.nextFollowUpAt).toISOString() : null,
        customFields: form.customFields || {},
      };

      if (editingLead) {
        await leadService.updateLead(editingLead.lead_id || editingLead.id, payload);
        toast.success('Lead updated successfully.');
      } else {
        await leadService.createLead(payload);
        toast.success('Lead created successfully.');
      }

      setCreateModalOpen(false);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to save lead.');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Assign Modal
  const openAssignModal = (lead) => {
    setLeadToAssign(lead);
    setAssignReason('');
    setAssignModalOpen(true);
  };

  // Submit Assignment
  const handleAssignLead = async () => {
    if (!leadToAssign) return;
    setSubmitting(true);
    try {
      const payload = {
        assignmentMethod: 'manual',
        ownerUserId: currentUserId,
        reason: assignReason.trim() || undefined
      };

      await leadService.assignLead(leadToAssign.lead_id || leadToAssign.id, payload);
      toast.success('Lead assigned to you successfully.');
      setAssignModalOpen(false);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to assign lead.');
    } finally {
      setSubmitting(false);
    }
  };

// Open Convert Modal
const openConvertModal = (lead) => {
  if (lead.status === 'converted') {
    toast.info('This lead is already converted.');
    return;
  }

  setLeadToConvert(lead);
  setConvertCompanyName(lead.company_name || '');
  setConvertDealName('');
  setConvertDealAmount('');
  setCreateAccount(false);
  setConvertModalOpen(true);
};

// Submit Lead Conversion
const handleConvertLead = async () => {
  if (!leadToConvert) return;

  setSubmitting(true);

  try {
    const payload = {
      createAccount,
      companyName: createAccount
        ? convertCompanyName.trim() || undefined
        : undefined,
      dealName: convertDealName.trim() || undefined,
      dealAmount: convertDealName.trim()
        ? (convertDealAmount ? parseFloat(convertDealAmount) : 0)
        : undefined,
    };

    const res = await leadService.convertLead(
      leadToConvert.lead_id || leadToConvert.id,
      payload
    );

    if (res.data?.data?.alreadyConverted) {
      toast.info('Lead was already converted.');
    } else {
      toast.success(
        `Lead successfully converted to Contact: ${leadToConvert.name}!`
      );
    }

    setConvertModalOpen(false);
    setLeadToConvert(null);
    loadLeads();
    loadMetadata();

  } catch (err) {
    toast.error(
      err.response?.data?.error?.message || 'Failed to convert lead.'
    );
  } finally {
    setSubmitting(false);
  }
};

  // Handle Quick Status Change
  const handleStatusChange = async (lead, newStatus) => {
    if (newStatus === lead.status) return;

    if (newStatus === 'lost' || newStatus === 'disqualified') {
      setPendingStatusLead(lead);
      setPendingTargetStatus(newStatus);
      setStatusReason('');
      setReasonModalOpen(true);
      return;
    }

    try {
      await leadService.updateLead(lead.lead_id || lead.id, { status: newStatus });
      toast.success(`Lead status changed to ${newStatus}.`);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Invalid status transition.');
    }
  };

  // Submit Status with Reason (Lost or Disqualified)
  const handleSubmitStatusWithReason = async () => {
    if (!statusReason.trim()) {
      toast.error('A reason is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = { status: pendingTargetStatus };
      if (pendingTargetStatus === 'lost') payload.lostReason = statusReason.trim();
      if (pendingTargetStatus === 'disqualified') payload.disqualificationReason = statusReason.trim();

      await leadService.updateLead(pendingStatusLead.lead_id || pendingStatusLead.id, payload);
      toast.success(`Lead marked as ${pendingTargetStatus}.`);
      setReasonModalOpen(false);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update lead status.');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Lead
  const handleDeleteLead = (lead) => {
    setDeleteConfirm({
      isOpen: true,
      lead,
      loading: false,
    });
  };

  const confirmDeleteLead = async () => {
    const lead = deleteConfirm.lead;
    if (!lead) return;
    setDeleteConfirm((prev) => ({ ...prev, loading: true }));
    try {
      await leadService.deleteLead(lead.lead_id || lead.id);
      setDeleteConfirm({ isOpen: false, lead: null, loading: false });
      toast.success('Lead deleted successfully.');
      loadLeads();
      loadMetadata();
    } catch (err) {
      setDeleteConfirm((prev) => ({ ...prev, loading: false }));
      toast.error(err.response?.data?.error?.message || 'Failed to delete lead.');
    }
  };

  // Toggle Source Active
  const handleToggleSource = async (sourceId, currentActive) => {
    try {
      await leadService.toggleSource(sourceId, !currentActive);
      setSources((prev) =>
        prev.map((s) => (s.lead_source_id === sourceId ? { ...s, active: !currentActive } : s))
      );
      toast.success('Source status updated.');
    } catch (err) {
      toast.error('Failed to toggle source.');
    }
  };

  // Toggle Round Robin Rule Active
  const handleToggleRule = async (ruleId, currentActive) => {
    try {
      await leadService.updateAssignmentRule(ruleId, { isActive: !currentActive });
      setRules((prev) =>
        prev.map((r) => (r.rule_id === ruleId ? { ...r, is_active: !currentActive } : r))
      );
      toast.success('Assignment rule updated.');
    } catch (err) {
      toast.error('Failed to update rule.');
    }
  };


  // Clear all filters
  // Export Leads to CSV
  const handleExportCsv = async () => {
    try {
      const res = await leadService.exportLeads({
        scope: activeTab,
        status: statusFilter || undefined,
        source_id: sourceFilter || undefined,
        search: searchTerm || undefined,
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `leads_export_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success('Leads exported successfully.');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to export leads.');
    }
  };

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setBusinessTypeFilter('');
    setSourceFilter('');
    setPage(1);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gray-200 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
              <Users size={26} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Leads Management</h1>
              <p className="text-sm text-gray-500">Capture, assign, track lifecycle, and convert leads into active CRM contacts.</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {(smsStatus?.canSend || isClientAdmin) && (
            <button
              type="button"
              onClick={() => {
                if (selectedLeadIds.size === 0 && leads.length > 0) {
                  setSelectedLeadIds(new Set(leads.map((l) => l.lead_id || l.id)));
                }
                setBulkSmsOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 shadow-sm transition cursor-pointer"
              title="Send a bulk SMS campaign to leads"
            >
              <MessageSquareText size={16} />
              Bulk SMS Campaign
            </button>
          )}

          {canCall && (
            <button
              type="button"
              onClick={() => {
                if (selectedLeadIds.size === 0 && leads.length > 0) {
                  setSelectedLeadIds(new Set(leads.map((l) => l.lead_id || l.id)));
                }
                setAutoDialerOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-white bg-gray-900 border border-gray-900 rounded-lg hover:bg-gray-800 shadow-sm transition cursor-pointer"
              title="Let the phone service call the selected leads for you"
            >
              <Phone size={16} />
              Auto Dialer
            </button>
          )}

          {selectedLeadIds.size > 0 && canAssign && (
            <button
              onClick={() => setBulkAssignOpen(true)}
              className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 shadow-sm transition"
            >
              Bulk Assign ({selectedLeadIds.size})
            </button>
          )}

          {canExport && (
            <button
              onClick={handleExportCsv}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 shadow-sm transition"
              title="Export CSV"
            >
              Export CSV
            </button>
          )}

          {canRecycleBin && (
            <button
              onClick={() => setRecycleBinOpen(true)}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 shadow-sm transition"
              title="Recycle Bin"
            >
              Recycle Bin
            </button>
          )}

          {canImport && (
            <button
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 shadow-sm transition"
            >
              <Upload size={16} />
              Import CSV
            </button>
          )}

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition"
          >
            <UserPlus size={16} />
            Add Lead
          </button>
        </div>
      </div>

      {/* Schema Notice Banner if unmigrated */}
      {schemaError && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-amber-800">
          <ShieldAlert className="w-5 h-5 mt-0.5 flex-shrink-0 text-amber-600" />
          <div className="text-sm">
            <span className="font-semibold">Notice: </span>
            {schemaError}
          </div>
        </div>
      )}

      {/* Summary KPI Cards */}
      {metrics && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Total Leads</p>
            <p className="text-2xl font-bold text-gray-900 mt-1">{metrics.total || 0}</p>
            <div className="flex gap-2 text-xs text-gray-500 mt-1">
              <span>{metrics.b2b || 0} B2B</span>
              <span>·</span>
              <span>{metrics.b2c || 0} B2C</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <p className="text-xs font-medium text-blue-600 uppercase tracking-wider">New</p>
            <p className="text-2xl font-bold text-blue-900 mt-1">{metrics.new || 0}</p>
            <p className="text-xs text-blue-500 mt-1">Awaiting action</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <p className="text-xs font-medium text-indigo-600 uppercase tracking-wider">Assigned</p>
            <p className="text-2xl font-bold text-indigo-900 mt-1">{metrics.assigned || 0}</p>
            <p className="text-xs text-indigo-500 mt-1">Under team care</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <p className="text-xs font-medium text-amber-600 uppercase tracking-wider">Qualified</p>
            <p className="text-2xl font-bold text-amber-900 mt-1">{metrics.qualified || 0}</p>
            <p className="text-xs text-amber-500 mt-1">High conversion chance</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <p className="text-xs font-medium text-emerald-600 uppercase tracking-wider">Converted</p>
            <p className="text-2xl font-bold text-emerald-900 mt-1">{metrics.converted || 0}</p>
            <p className="text-xs text-emerald-600 font-medium mt-1">{metrics.conversionRate}% rate</p>
          </div>

          <div className={`p-4 rounded-xl border shadow-sm ${metrics.unassigned > 0 ? 'bg-orange-50 border-orange-200' : 'bg-white border-gray-200'}`}>
            <p className="text-xs font-medium text-orange-600 uppercase tracking-wider">Unassigned</p>
            <p className="text-2xl font-bold text-orange-900 mt-1">{metrics.unassigned || 0}</p>
            <p className="text-xs text-orange-600 mt-1">Needs round robin or manual</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-gray-200 space-x-6 text-sm font-medium">
        <button
          onClick={() => { setActiveTab('all'); setPage(1); }}
          className={`pb-3 border-b-2 transition ${activeTab === 'all' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          All Leads
        </button>

        <button
          onClick={() => { setActiveTab('my'); setPage(1); }}
          className={`pb-3 border-b-2 transition ${activeTab === 'my' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          My Leads
        </button>

        <button
          onClick={() => { setActiveTab('unassigned'); setPage(1); }}
          className={`pb-3 border-b-2 transition ${activeTab === 'unassigned' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          Unassigned Leads
          {metrics?.unassigned > 0 && (
            <span className="ml-2 px-2 py-0.5 text-xs font-semibold bg-orange-100 text-orange-700 rounded-full">
              {metrics.unassigned}
            </span>
          )}
        </button>

        <button
          onClick={() => { setActiveTab('team'); }}
          className={`pb-3 border-b-2 transition ${activeTab === 'team' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >
          Team Leads
        </button>

        {canManageSources && (
          <button
            onClick={() => setActiveTab('sources')}
            className={`pb-3 border-b-2 transition ${activeTab === 'sources' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            Lead Sources
          </button>
        )}

        {canManageRules && (
          <button
            onClick={() => setActiveTab('rules')}
            className={`pb-3 border-b-2 transition ${activeTab === 'rules' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            Round Robin Rules
          </button>
        )}

        {canManageForms && (
          <button
            onClick={() => setActiveTab('form')}
            className={`pb-3 border-b-2 transition ${activeTab === 'form' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            Lead Form
          </button>
        )}

        {canManageIntegrations && (
          <button
            onClick={() => setActiveTab('integrations')}
            className={`pb-3 border-b-2 transition ${activeTab === 'integrations' ? 'border-blue-600 text-blue-600 font-semibold' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            Integrations
          </button>
        )}
      </div>

      {/* Tab: Leads Workspace (All, My, Unassigned) */}
      {(activeTab === 'all' || activeTab === 'my' || activeTab === 'unassigned') && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
              <input
                type="text"
                placeholder="Search by name, company, email or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">All Statuses</option>
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>

              <select
                value={businessTypeFilter}
                onChange={(e) => { setBusinessTypeFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">All Business Types</option>
                <option value="B2B">B2B (Corporate)</option>
                <option value="B2C">B2C (Individual)</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">All Sources</option>
                {sources.map((src) => (
                  <option key={src.lead_source_id} value={src.lead_source_id}>{src.name}</option>
                ))}
              </select>

              {(searchTerm || statusFilter || businessTypeFilter || sourceFilter) && (
                <button
                  onClick={resetFilters}
                  className="px-3 py-2 text-sm text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                >
                  Clear
                </button>
              )}

              <button
                onClick={loadLeads}
                className="p-2 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition"
                title="Refresh leads list"
              >
                <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Bulk Actions Banner */}
          {selectedLeadIds.size > 0 && (
            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 px-4 py-2.5 rounded-xl mb-3 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-blue-900">
                  {selectedLeadIds.size} lead{selectedLeadIds.size === 1 ? '' : 's'} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLeadIds(new Set())}
                  className="text-xs text-blue-600 hover:text-blue-800 underline font-medium"
                >
                  Clear selection
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkWhatsAppOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold rounded-lg shadow-sm transition cursor-pointer"
                  title="Send a WhatsApp campaign to selected leads"
                >
                  <MessageSquareText size={14} />
                  Bulk WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setBulkMailOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm transition cursor-pointer"
                  title="Send an email campaign to selected leads"
                >
                  <Mail size={14} />
                  Bulk Email
                </button>
                {(smsStatus?.canSend || isClientAdmin) && (
                  <button
                    type="button"
                    onClick={() => setBulkSmsOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-sm transition cursor-pointer"
                  >
                    <MessageSquareText size={14} />
                    Send Bulk SMS
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Table Container */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-medium">
                    <th className="py-3.5 px-4 w-10 text-center">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        checked={leads.length > 0 && selectedLeadIds.size === leads.length}
                        onChange={toggleSelectAll}
                        aria-label="Select all leads"
                      />
                    </th>
                    <th className="py-3.5 px-4">Lead / Company</th>
                    <th className="py-3.5 px-4">Contact</th>
                    <th className="py-3.5 px-4">Source</th>
                    <th className="py-3.5 px-4">Urgency</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Assignee</th>
                    <th className="py-3.5 px-4">Next Follow-Up</th>
                    <th className="py-3.5 px-4">Active</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-gray-400">
                        <div className="flex justify-center items-center gap-2">
                          <RefreshCw className="animate-spin text-blue-500" size={20} />
                          <span>Loading leads...</span>
                        </div>
                      </td>
                    </tr>
                  ) : leads.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-gray-400">
                        <Users size={32} className="mx-auto mb-2 text-gray-300" />
                        <p className="font-medium text-gray-600">No leads found</p>
                        <p className="text-xs text-gray-400 mt-1">Try adjusting your filters or create a new lead.</p>
                      </td>
                    </tr>
                  ) : (
                    leads.map((lead) => {
                      const isB2B = lead.business_type === 'B2B';
                      const statusStyle = STATUS_OPTIONS.find((s) => s.value === lead.status)?.color || 'bg-gray-100 text-gray-700';
                      const isSelected = selectedLeadIds.has(lead.lead_id || lead.id);

                      return (
                        <tr
                          key={lead.lead_id || lead.id}
                          className={`hover:bg-gray-50/70 transition ${isSelected ? 'bg-blue-50/40' : ''}`}
                        >
                          {/* Checkbox */}
                          <td className="py-3.5 px-4 text-center">
                            <input
                              type="checkbox"
                              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              checked={isSelected}
                              onChange={() => toggleSelectLead(lead.lead_id || lead.id)}
                              aria-label={`Select ${lead.name}`}
                            />
                          </td>

                          {/* Name / Company */}
                          <td className="py-3.5 px-4">
                            <Link
                              to={`/module/leads/${lead.lead_id || lead.id}/timeline`}
                              className="font-medium text-gray-900 hover:text-blue-600 hover:underline"
                              title="Open lead details"
                            >
                              {lead.name}
                            </Link>
                            {isB2B ? (
                              <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                                <Building2 size={13} className="text-gray-400" />
                                <span className="font-medium text-gray-700">{lead.company_name || 'B2B'}</span>
                                {lead.job_title && <span className="text-gray-400">· {lead.job_title}</span>}
                              </div>
                            ) : (
                              <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-gray-100 text-gray-600 rounded mt-0.5">
                                B2C
                              </span>
                            )}
                          </td>

                          {/* Contact */}
                          <td className="py-3.5 px-4">
                            <div className="text-xs space-y-0.5">
                              {lead.email ? (
                                <div className="flex items-center gap-1.5 text-gray-700">
                                  <Mail size={12} className="text-gray-400" />
                                  <span>{lead.email}</span>
                                </div>
                              ) : null}
                              {lead.phone ? (
                                <div className="flex items-center gap-1.5 text-gray-700">
                                  <Phone size={12} className="text-gray-400" />
                                  <span>{lead.phone}</span>
                                </div>
                              ) : null}
                              {!lead.email && !lead.phone && <span className="text-gray-400">—</span>}
                            </div>
                          </td>

                          {/* Source */}
                          <td className="py-3.5 px-4">
                            <span className="text-xs font-medium text-gray-700 bg-gray-100 px-2.5 py-1 rounded-md">
                              {lead.source_name || lead.source || 'Direct'}
                            </span>
                          </td>

                          {/* Urgency */}
                          <td className="py-3.5 px-4">
                            <span className="text-xs text-gray-600">
                              {lead.lead_type_name || '—'}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-4">
                            <select
                              value={lead.status}
                              disabled={lead.status === 'converted'}
                              onChange={(e) => handleStatusChange(lead, e.target.value)}
                              className={`text-xs font-semibold px-2.5 py-1 rounded-full border cursor-pointer focus:outline-none ${statusStyle} ${lead.status === 'converted' ? 'cursor-not-allowed opacity-80' : ''}`}
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </td>

                          {/* Assignee */}
                          <td className="py-3.5 px-4">
                            {lead.owner_name ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">
                                  {lead.owner_name.charAt(0).toUpperCase()}
                                </div>
                                <span className="text-xs font-medium text-gray-800">{lead.owner_name}</span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-full">
                                Unassigned
                              </span>
                            )}
                          </td>

                          {/* Next Follow Up */}
                          <td className="py-3.5 px-4 text-xs text-gray-600">
                            {lead.next_follow_up_at ? (
                              <div className="flex items-center gap-1">
                                <Calendar size={13} className="text-gray-400" />
                                <span>{new Date(lead.next_follow_up_at).toLocaleDateString()}</span>
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* Lead activity timeline */}
                          <td className="py-3.5 px-4">
                            <Link
                              to={`/module/leads/${lead.lead_id || lead.id}/timeline`}
                              aria-label={`Open ${lead.name}'s activity timeline`}
                              className="inline-flex items-center justify-center rounded-md p-2 text-blue-700 hover:bg-blue-50 hover:text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              title="Open activity timeline"
                            >
                              <Activity size={16} aria-hidden="true" />
                            </Link>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {canAssign && (
                                <button
                                  onClick={() => openAssignModal(lead)}
                                  className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                                  title="Assign Lead"
                                >
                                  <UserCheck size={16} />
                                </button>
                              )}

                              {canConvert && (
                                <button
                                  disabled={lead.status === 'converted'}
                                  onClick={() => openConvertModal(lead)}
                                  className={`p-1.5 rounded-lg transition ${lead.status === 'converted' ? 'text-emerald-500 cursor-not-allowed opacity-60' : 'text-gray-500 hover:text-emerald-600 hover:bg-emerald-50'}`}
                                  title={lead.status === 'converted' ? 'Already converted' : 'Convert to Contact'}
                                >
                                  <ArrowRightLeft size={16} />
                                </button>
                              )}

                              {smsStatus?.canSend && (
                                <button
                                  disabled={!lead.phone}
                                  onClick={() => setSmsLead(lead)}
                                  className={`p-1.5 rounded-lg transition ${lead.phone ? 'text-gray-500 hover:text-orange-600 hover:bg-orange-50' : 'text-gray-300 cursor-not-allowed'}`}
                                  title={lead.phone ? 'Send SMS' : 'No phone number saved for this lead'}
                                >
                                  <MessageSquareText size={16} />
                                </button>
                              )}

                              <CallLeadButton lead={lead} />

                              <button
                                onClick={() => openEditModal(lead)}
                                className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                                title="Edit Lead"
                              >
                                <Edit2 size={16} />
                              </button>

                              {!isEmployee && (
                                <button
                                  onClick={() => handleDeleteLead(lead)}
                                  className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                                  title="Delete Lead"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-gray-200 flex items-center justify-between text-sm text-gray-600">
                <div>
                  Showing {Math.min((page - 1) * limit + 1, totalLeads)} to {Math.min(page * limit, totalLeads)} of {totalLeads} leads
                </div>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <ChevronLeft size={16} /> Previous
                  </button>
                  <span className="px-3 py-1.5 font-medium text-gray-800">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    Next <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Team Leads Progress & Manager Overview */}
      {activeTab === 'team' && (
        <TeamProgressView />
      )}

      {/* Tab: Configurable Lead Sources */}
      {activeTab === 'sources' && canManageSources && (
        <LeadSourcesTab
          sources={sources}
          onToggleSource={handleToggleSource}
        />
      )}

      {/* Tab: Round Robin Configuration */}
      {activeTab === 'rules' && canManageRules && (
        <LeadRulesTab
          rules={rules}
          onToggleRule={handleToggleRule}
        />
      )}

      {/* Tab: Lead Form Configuration & Settings */}

      {/* Tab: Lead Intake & Ingestion Integrations */}
      {activeTab === 'integrations' && canManageIntegrations && (
        <Suspense fallback={<TabLoadingFallback />}>
          <IntegrationsTab leadSources={sources} />
        </Suspense>
      )}

      {/* Tab: Lead Form Configuration & Settings */}
      {activeTab === 'form' && canManageForms && (
        <Suspense fallback={<TabLoadingFallback />}>
          <LeadFormTab
            canCustomizeForm={canCustomizeForm}
            leadFormCurrencyCode={leadFormCurrencyCode}
            onSchemaChanged={loadMetadata}
          />
        </Suspense>
      )}

      {/* --- MODAL: Create / Edit Lead --- */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">
                {editingLead ? 'Edit Lead' : 'Create New Lead'}
              </h2>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={20} />
              </button>
            </div>

            {duplicateWarning && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-800 text-xs">
                <AlertCircle className="w-4 h-4 mt-0.5 text-amber-600 flex-shrink-0" />
                <div>
                  <span className="font-semibold">Potential Duplicate: </span>
                  A lead already exists with matching contact info: <span className="font-medium">{duplicateWarning.name}</span> ({duplicateWarning.status}).
                </div>
              </div>
            )}

            <form onSubmit={handleSaveLead} className="space-y-4">
              {/* Business Type Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Business Type</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, businessType: 'B2C' }))}
                    className={`py-2 px-3 border rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${form.businessType === 'B2C' ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-white border-gray-300 text-gray-600'}`}
                  >
                    <Users size={15} /> B2C (Individual)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, businessType: 'B2B' }))}
                    className={`py-2 px-3 border rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${form.businessType === 'B2B' ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-white border-gray-300 text-gray-600'}`}
                  >
                    <Building2 size={15} /> B2B (Corporate)
                  </button>
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  value={form.name}
                  onChange={handleFormChange}
                  placeholder="e.g. John Doe"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              {/* B2B Company & Job Title */}
              {form.businessType === 'B2B' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Company Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="companyName"
                      required
                      value={form.companyName}
                      onChange={handleFormChange}
                      placeholder="e.g. Acme Corp"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Job Title</label>
                    <input
                      type="text"
                      name="jobTitle"
                      value={form.jobTitle}
                      onChange={handleFormChange}
                      placeholder="e.g. Procurement Lead"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Email & Phone */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={handleFormChange}
                    placeholder="john@example.com"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    name="phone"
                    value={form.phone}
                    onChange={handleFormChange}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Source & Urgency */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Lead Source</label>
                  <select
                    name="sourceId"
                    value={form.sourceId}
                    onChange={handleFormChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="">Select source...</option>
                    {sources.map((s) => (
                      <option key={s.lead_source_id} value={s.lead_source_id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Urgency / Temperature</label>
                  <select
                    name="leadTypeId"
                    value={form.leadTypeId}
                    onChange={handleFormChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="">Select urgency...</option>
                    {leadTypes.map((t) => (
                      <option key={t.lead_type_id} value={t.lead_type_id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status & Next Follow-Up */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Status</label>
                  <select
                    name="status"
                    value={form.status}
                    onChange={handleFormChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Next Follow-Up</label>
                  <input
                    type="datetime-local"
                    name="nextFollowUpAt"
                    value={form.nextFollowUpAt}
                    onChange={handleFormChange}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Notes</label>
                <textarea
                  name="notes"
                  rows={2}
                  value={form.notes}
                  onChange={handleFormChange}
                  placeholder="Additional context about this prospect..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>


              {/* Dynamic Custom Fields */}
              {formSchema.filter(f => !f.is_fixed && !f.is_system && f.active).length > 0 && (
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                  <div className="text-xs font-bold text-gray-700 uppercase tracking-wider">Custom Fields</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {formSchema.filter(f => !f.is_fixed && !f.is_system && f.active).map(f => (
                      <div key={f.field_key} className={f.field_type === 'textarea' ? 'md:col-span-2' : ''}>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {f.label} {f.required && <span className="text-red-500">*</span>}
                        </label>
                        {f.field_type === 'select' ? (
                          <select
                            value={form.customFields?.[f.field_key] || ''}
                            onChange={(e) => setForm(p => ({ ...p, customFields: { ...p.customFields, [f.field_key]: e.target.value } }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                            required={f.required}
                          >
                            <option value="">{f.placeholder || 'Select option...'}</option>
                            {(f.options || []).map((opt, idx) => {
                              const val = typeof opt === 'object' && opt !== null ? (opt.value ?? opt.label) : opt;
                              const lbl = typeof opt === 'object' && opt !== null ? (opt.label ?? opt.value) : opt;
                              return <option key={idx} value={val}>{lbl}</option>;
                            })}
                          </select>
                        ) : f.field_type === 'boolean' ? (
                          <div className="flex items-center gap-2 pt-2">
                            <input
                              type="checkbox"
                              id={`cf_${f.field_key}`}
                              checked={Boolean(form.customFields?.[f.field_key])}
                              onChange={(e) => setForm(p => ({ ...p, customFields: { ...p.customFields, [f.field_key]: e.target.checked } }))}
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-gray-300"
                            />
                            <label htmlFor={`cf_${f.field_key}`} className="text-xs text-gray-600">
                              {f.placeholder || f.label}
                            </label>
                          </div>
                        ) : f.field_type === 'textarea' ? (
                          <textarea
                            rows={2}
                            value={form.customFields?.[f.field_key] || ''}
                            onChange={(e) => setForm(p => ({ ...p, customFields: { ...p.customFields, [f.field_key]: e.target.value } }))}
                            placeholder={f.placeholder || ''}
                            required={f.required}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                          />
                        ) : f.field_type === 'currency' ? (
                          <div className="relative">
                            {getCurrencySymbol(f.config?.currency_code || leadFormCurrencyCode) ? (
                              <span className="absolute left-3 top-2 text-gray-500 text-sm font-medium">
                                {getCurrencySymbol(f.config?.currency_code || leadFormCurrencyCode)}
                              </span>
                            ) : null}
                            <input
                              type="number"
                              step="0.01"
                              value={form.customFields?.[f.field_key] || ''}
                              onChange={(e) => setForm(p => ({ ...p, customFields: { ...p.customFields, [f.field_key]: e.target.value } }))}
                              placeholder={f.placeholder || '0.00'}
                              required={f.required}
                              className={`w-full ${getCurrencySymbol(f.config?.currency_code || leadFormCurrencyCode) ? 'pl-7 pr-3' : 'px-3'} py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none`}
                            />
                          </div>
                        ) : (
                          <input
                            type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : f.field_type === 'url' ? 'url' : 'text'}
                            value={form.customFields?.[f.field_key] || ''}
                            onChange={(e) => setForm(p => ({ ...p, customFields: { ...p.customFields, [f.field_key]: e.target.value } }))}
                            placeholder={f.placeholder || ''}
                            required={f.required}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                          />
                        )}
                        {f.help_text && <p className="text-[10px] text-gray-400 mt-0.5">{f.help_text}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Buttons */}
              <div className="flex justify-end gap-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingLead ? 'Update Lead' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Assign Lead --- */}
      {assignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">Assign Lead</h2>
              <button onClick={() => setAssignModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="text-sm text-gray-600">
              Assign <span className="font-semibold text-gray-900">{leadToAssign?.name}</span> to the currently signed-in user:
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Assignee</label>
              <select value={currentUserId} disabled className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-gray-50 text-gray-700">
                {selfAssignees.map((assignee) => <option key={assignee.user_id || assignee.id} value={assignee.user_id || assignee.id}>{assignee.user_name || assignee.name || assignee.email}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Reason / Note (optional)</label>
              <input
                type="text"
                placeholder="e.g. Territory reassignment"
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleAssignLead}
                className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition disabled:opacity-50"
              >
                {submitting ? 'Assigning...' : 'Confirm Assignment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL: Convert Lead --- */}

{convertModalOpen && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">

      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            Convert Lead
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Create a Contact and optionally associate an Account or Deal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setConvertModalOpen(false)}
          className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
          disabled={submitting}
        >
          <X size={20} />
        </button>
      </div>

      <div className="space-y-5 px-6 py-5">

        <div className="rounded-lg bg-blue-50 p-3">
          <p className="text-xs font-medium uppercase text-blue-600">
            Converting Lead
          </p>
          <p className="mt-1 font-semibold text-gray-900">
            {leadToConvert?.name}
          </p>
          <p className="text-sm text-gray-600">
            {leadToConvert?.email || 'No email'}
            {leadToConvert?.phone ? ` · ${leadToConvert.phone}` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-gray-200 p-4">
          <div className="flex items-center gap-2">
            <UserCheck size={18} className="text-blue-600" />
            <p className="font-semibold text-gray-900">
              Contact
            </p>
            <span className="ml-auto rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-700">
              Required
            </span>
          </div>

          <p className="mt-2 text-sm text-gray-500">
            A Contact will always be created using the Lead's details.
          </p>
        </div>

        <div className="space-y-3 rounded-lg border border-gray-200 p-4">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={createAccount}
              onChange={(e) => setCreateAccount(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600"
            />
            <Building2 size={18} className="text-blue-600" />
            <span className="text-sm font-semibold text-gray-800">
              Create or link an Account
            </span>
            <span className="ml-auto text-xs text-gray-400">
              Optional
            </span>
          </label>

          {createAccount && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Company Name
              </label>
              <input
                type="text"
                value={convertCompanyName}
                onChange={(e) => setConvertCompanyName(e.target.value)}
                placeholder="Enter company name"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-lg border border-gray-200 p-4">
          <div className="flex items-center gap-2">
            <Briefcase size={18} className="text-blue-600" />
            <span className="text-sm font-semibold text-gray-800">
              Create a Deal
            </span>
            <span className="ml-auto text-xs text-gray-400">
              Optional
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Deal Name
            </label>
            <input
              type="text"
              value={convertDealName}
              onChange={(e) => setConvertDealName(e.target.value)}
              placeholder="Leave blank to skip Deal creation"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {convertDealName.trim() && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Expected Deal Amount
              </label>
              <input
                type="number"
                min="0"
                value={convertDealAmount}
                onChange={(e) => setConvertDealAmount(e.target.value)}
                placeholder="e.g. 50000"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
        </div>

      </div>

      <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
        <button
          type="button"
          onClick={() => setConvertModalOpen(false)}
          disabled={submitting}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={handleConvertLead}
          disabled={submitting}
          className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? 'Converting...' : 'Convert Lead'}
        </button>
      </div>

    </div>
  </div>
)}


      {/* --- MODAL: Reason (Lost or Disqualified) --- */}
      {reasonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">
                Reason Required ({pendingTargetStatus === 'lost' ? 'Lost Lead' : 'Disqualified Lead'})
              </h2>
              <button onClick={() => setReasonModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <p className="text-sm text-gray-600">
              Please specify why <span className="font-semibold text-gray-900">{pendingStatusLead?.name}</span> is being marked as {pendingTargetStatus}:
            </p>

            <div>
              <textarea
                required
                rows={3}
                placeholder="State the reason clearly..."
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setReasonModalOpen(false)}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !statusReason.trim()}
                onClick={handleSubmitStatusWithReason}
                className="px-4 py-2 text-sm text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL: CSV Import Wizard --- */}
      <Suspense fallback={null}>
        {importModalOpen && (
          <CsvImportWizardModal
            isOpen={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            sources={sources}
            onSuccess={() => {
              loadLeads();
              loadMetadata();
            }}
          />
        )}
      </Suspense>

      <SendSmsDialog
        open={Boolean(smsLead)}
        onClose={() => setSmsLead(null)}
        leadId={smsLead?.lead_id || smsLead?.id}
        lead={smsLead}
      />

      <AutoDialerDialog
        open={autoDialerOpen}
        onClose={() => setAutoDialerOpen(false)}
        selectedLeads={leads.filter((l) => selectedLeadIds.has(l.lead_id || l.id))}
        onSent={() => setSelectedLeadIds(new Set())}
      />

      <SendBulkSmsDialog
        open={bulkSmsOpen}
        onClose={() => setBulkSmsOpen(false)}
        selectedLeads={leads.filter((l) => selectedLeadIds.has(l.lead_id || l.id))}
        onSent={() => {
          setSelectedLeadIds(new Set());
          loadLeads();
        }}
      />

      <SendBulkMailDialog
        open={bulkMailOpen}
        onClose={() => setBulkMailOpen(false)}
        selectedLeads={leads.filter((lead) => selectedLeadIds.has(lead.lead_id || lead.id))}
        onSent={() => {
          setSelectedLeadIds(new Set());
          loadLeads();
        }}
      />

      <SendBulkWhatsAppDialog
        open={bulkWhatsAppOpen}
        onClose={() => setBulkWhatsAppOpen(false)}
        selectedLeads={leads.filter((lead) => selectedLeadIds.has(lead.lead_id || lead.id))}
        onSent={() => setSelectedLeadIds(new Set())}
      />

      {/* Destructive confirmation for lead deletion */}
      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        title="Delete Lead"
        message={`Are you sure you want to delete lead "${deleteConfirm.lead?.name}"? This action cannot be undone.`}
        confirmText="Delete Lead"
        confirmVariant="danger"
        loading={deleteConfirm.loading}
        onConfirm={confirmDeleteLead}
        onCancel={() => setDeleteConfirm({ isOpen: false, lead: null, loading: false })}
      />
    </div>
  );
}
