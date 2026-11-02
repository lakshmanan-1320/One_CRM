import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users, UserCheck, Shuffle, ArrowRightLeft, UserPlus, Filter,
  Search, RefreshCw, Upload, AlertCircle, CheckCircle2, XCircle,
  Building2, Briefcase, Mail, Phone, Calendar, Clock, ChevronDown,
  Edit2, Trash2, Check, X, ShieldAlert, Sparkles, Layers, Sliders, ChevronLeft, ChevronRight,
  MessageSquareText, Activity
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import leadService from '../../services/leadService';
import SendSmsDialog from '../../features/sms/components/SendSmsDialog';
import CallLeadButton from '../../features/calling/components/CallLeadButton';
import AutoDialerDialog from '../../features/calling/components/AutoDialerDialog';
import { useCallingStore } from '../../features/calling/store/useCallingStore';
import SendBulkSmsDialog from '../../features/sms/components/SendBulkSmsDialog';
import { useSmsStore } from '../../features/sms/store/useSmsStore';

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

export default function LeadsPage() {
    const { user, panel, me, permissions: ctxPermissions } = useAuth();

  // SMS: the row action shows only when SMS is on and this user may send.
  const smsStatus = useSmsStore((state) => state.status);
  const fetchSmsStatus = useSmsStore((state) => state.fetchStatus);
  const [smsLead, setSmsLead] = useState(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState(new Set());
  const [bulkSmsOpen, setBulkSmsOpen] = useState(false);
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

  // Role permissions: dynamic, governed by tenant role permissions
  const permissionsList = ctxPermissions || me?.permissions || user?.permissions || [];
  const isClientAdmin = panel === 'client_admin' || user?.is_client_admin;
  const canAssign = isClientAdmin || permissionsList.includes('leads.assign');
  const canConvert = isClientAdmin || permissionsList.includes('leads.convert');
  const canManageSources = isClientAdmin || permissionsList.includes('leads.manage_sources');
  const canManageRules = isClientAdmin || permissionsList.includes('leads.manage_rules');
  const isEmployee = !canAssign && !canConvert && panel === 'employee';




  // Navigation tabs

   // Navigation tabs
  const [activeTab, setActiveTab] = useState('all');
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
  const [rules, setRules] = useState([]);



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
  const [assignMode, setAssignMode] = useState('manual'); // 'manual' or 'round_robin'
  const [targetUserId, setTargetUserId] = useState('');
  const [assignReason, setAssignReason] = useState('');

  // Conversion Modal
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [leadToConvert, setLeadToConvert] = useState(null);
  const [convertCompanyName, setConvertCompanyName] = useState('');
  const [convertDealName, setConvertDealName] = useState('');
  const [convertDealAmount, setConvertDealAmount] = useState('');

  // Reason Modal (for status change to lost or disqualified)
  const [reasonModalOpen, setReasonModalOpen] = useState(false);
  const [pendingStatusLead, setPendingStatusLead] = useState(null);
  const [pendingTargetStatus, setPendingTargetStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');

  // CSV Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState([]);
  const [importing, setImporting] = useState(false);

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
    setForm(emptyLead);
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
    setAssignMode('manual');
    setTargetUserId(lead.owner_user_id || (assignees[0]?.user_id || ''));
    setAssignReason('');
    setAssignModalOpen(true);
  };

  // Submit Assignment
  const handleAssignLead = async () => {
    if (!leadToAssign) return;
    setSubmitting(true);
    try {
      const payload = {
        assignmentMethod: assignMode,
        ownerUserId: assignMode === 'manual' ? targetUserId : null,
        reason: assignReason.trim() || undefined
      };

      await leadService.assignLead(leadToAssign.lead_id || leadToAssign.id, payload);
      toast.success(
        assignMode === 'round_robin'
          ? 'Lead assigned automatically via Round Robin!'
          : 'Lead assigned successfully.'
      );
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
    setConvertDealName(lead.company_name ? `${lead.company_name} Opportunity` : `${lead.name} Deal`);
    setConvertDealAmount('');
    setConvertModalOpen(true);
  };

  // Submit Lead Conversion
  const handleConvertLead = async () => {
    if (!leadToConvert) return;
    setSubmitting(true);
    try {
      const payload = {
        companyName: convertCompanyName.trim() || undefined,
        dealName: convertDealName.trim() || undefined,
        dealAmount: convertDealAmount ? parseFloat(convertDealAmount) : undefined,
      };

      const res = await leadService.convertLead(leadToConvert.lead_id || leadToConvert.id, payload);
      if (res.data?.data?.alreadyConverted) {
        toast.info('Lead was already converted.');
      } else {
        toast.success(`Lead successfully converted to Contact: ${leadToConvert.name}!`);
      }
      setConvertModalOpen(false);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to convert lead.');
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
  const handleDeleteLead = async (lead) => {
    if (!window.confirm(`Are you sure you want to delete lead "${lead.name}"?`)) return;
    try {
      await leadService.deleteLead(lead.lead_id || lead.id);
      toast.success('Lead deleted successfully.');
      loadLeads();
      loadMetadata();
    } catch (err) {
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

  // Handle CSV file selection and parsing
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result;
      if (typeof text !== 'string') return;
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) return;

      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const parsedRows = [];

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
        if (values.length < 1 || !values[0]) continue;

        const rowObj = {
          name: values[headers.indexOf('name')] || values[0],
          email: values[headers.indexOf('email')] || '',
          phone: values[headers.indexOf('phone')] || '',
          businessType: (values[headers.indexOf('businesstype')] || values[headers.indexOf('business_type')] || 'B2C').toUpperCase() === 'B2B' ? 'B2B' : 'B2C',
          companyName: values[headers.indexOf('companyname')] || values[headers.indexOf('company_name')] || '',
          jobTitle: values[headers.indexOf('jobtitle')] || values[headers.indexOf('job_title')] || '',
          source: values[headers.indexOf('source')] || 'manual',
          notes: values[headers.indexOf('notes')] || '',
        };
        parsedRows.push(rowObj);
      }
      setImportPreview(parsedRows);
    };
    reader.readAsText(file);
  };

  // Execute Batch CSV Import
  const handleExecuteImport = async () => {
    if (importPreview.length === 0) {
      toast.error('No rows to import.');
      return;
    }
    setImporting(true);
    try {
      const res = await leadService.importLeads(importPreview);
      const result = res.data?.data || res.data;
      toast.success(`Import completed: ${result.imported} leads added, ${result.skipped} skipped.`);
      setImportModalOpen(false);
      setImportFile(null);
      setImportPreview([]);
      loadLeads();
      loadMetadata();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to import CSV.');
    } finally {
      setImporting(false);
    }
  };

  // Clear all filters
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

          {canAssign && (
            <button
              onClick={() => { setImportModalOpen(true); setImportPreview([]); setImportFile(null); }}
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

      {/* Tab: Configurable Lead Sources */}
      {activeTab === 'sources' && canManageSources && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Lead Sources Management</h2>
            <p className="text-sm text-gray-500">Enable or disable digital, social, paid ads, and direct lead sources for your workspace.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sources.map((src) => (
              <div key={src.lead_source_id} className="p-4 border border-gray-200 rounded-xl flex items-center justify-between hover:border-gray-300 transition">
                <div>
                  <div className="font-semibold text-gray-800">{src.name}</div>
                  <div className="text-xs text-gray-400 mt-0.5">{src.source_code} · {src.source_type}</div>
                </div>
                <button
                  onClick={() => handleToggleSource(src.lead_source_id, src.active)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 ${src.active ? 'bg-blue-600 justify-end' : 'bg-gray-300 justify-start'}`}
                >
                  <div className="bg-white w-4 h-4 rounded-full shadow-md transform transition" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Round Robin Configuration */}
      {activeTab === 'rules' && canManageRules && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-6">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Round Robin Auto-Assignment Settings</h2>
            <p className="text-sm text-gray-500">Configure deterministic, shift-aware rotation across active team members with concurrency locking.</p>
          </div>

          {rules.length === 0 ? (
            <p className="text-sm text-gray-500">No active assignment rules found.</p>
          ) : (
            rules.map((rule) => (
              <div key={rule.rule_id} className="border border-gray-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-gray-800">{rule.rule_name}</h3>
                    <p className="text-xs text-gray-500">Type: {rule.rule_type} · Assignments completed: {rule.assignment_count}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-gray-600">Active Status</span>
                    <button
                      onClick={() => handleToggleRule(rule.rule_id, rule.is_active)}
                      className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 ${rule.is_active ? 'bg-blue-600 justify-end' : 'bg-gray-300 justify-start'}`}
                    >
                      <div className="bg-white w-4 h-4 rounded-full shadow-md transform transition" />
                    </button>
                  </div>
                </div>

                <div className="bg-gray-50 p-4 rounded-lg text-xs space-y-1.5 text-gray-600 border border-gray-200">
                  <div className="font-semibold text-gray-700">Rotation Policy:</div>
                  <p>• Only active users with role matching ({JSON.stringify(rule.eligible_role_codes)}) are eligible.</p>
                  <p>• Cursor advances deterministically after each assignment to eliminate agent starvation.</p>
                  <p>• Uses PostgreSQL <code className="bg-gray-200 px-1 py-0.5 rounded">SELECT ... FOR UPDATE</code> row-level locking to prevent race conditions during concurrent intake.</p>
                </div>
              </div>
            ))
          )}
        </div>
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
              Assign <span className="font-semibold text-gray-900">{leadToAssign?.name}</span> to a team member:
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAssignMode('manual')}
                className={`p-3 border rounded-xl text-xs font-semibold flex flex-col items-center gap-1.5 transition ${assignMode === 'manual' ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-white border-gray-200 text-gray-600'}`}
              >
                <UserCheck size={18} />
                Manual Assign
              </button>

              <button
                type="button"
                onClick={() => setAssignMode('round_robin')}
                className={`p-3 border rounded-xl text-xs font-semibold flex flex-col items-center gap-1.5 transition ${assignMode === 'round_robin' ? 'bg-indigo-50 border-indigo-600 text-indigo-700' : 'bg-white border-gray-200 text-gray-600'}`}
              >
                <Shuffle size={18} />
                Round Robin
              </button>
            </div>

            {assignMode === 'manual' ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Select Assignee</label>
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {assignees.map((u) => (
                    <option key={u.user_id} value={u.user_id}>
                      {u.user_name} ({u.role_name})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="p-3 bg-indigo-50 rounded-xl text-xs text-indigo-800 border border-indigo-200">
                Will automatically assign to the next active agent in deterministic order using transactional concurrency locking.
              </div>
            )}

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
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">Convert Lead to Contact</h2>
              <button onClick={() => setConvertModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
              Converting this lead will create a verified CRM Contact linked to an Account, mark the lead as Converted, and record conversion history.
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Contact Name</label>
                <input
                  type="text"
                  disabled
                  value={leadToConvert?.name || ''}
                  className="w-full px-3 py-2 border border-gray-200 bg-gray-50 rounded-lg text-sm text-gray-600"
                />
              </div>

              {leadToConvert?.business_type === 'B2B' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Company Account Name</label>
                  <input
                    type="text"
                    value={convertCompanyName}
                    onChange={(e) => setConvertCompanyName(e.target.value)}
                    placeholder="Company name for account"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Opportunity / Deal Name (optional)</label>
                <input
                  type="text"
                  value={convertDealName}
                  onChange={(e) => setConvertDealName(e.target.value)}
                  placeholder="Deal name"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Expected Deal Amount (optional)</label>
                <input
                  type="number"
                  min="0"
                  value={convertDealAmount}
                  onChange={(e) => setConvertDealAmount(e.target.value)}
                  placeholder="e.g. 50000"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setConvertModalOpen(false)}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConvertLead}
                className="px-4 py-2 text-sm text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition disabled:opacity-50"
              >
                {submitting ? 'Converting...' : 'Convert to Contact'}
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

      {/* --- MODAL: CSV Import --- */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">Import Leads from CSV</h2>
              <button onClick={() => setImportModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800">
              Expected CSV columns: <code className="bg-blue-100 px-1 py-0.5 rounded font-mono">Name, Email, Phone, BusinessType (B2B/B2C), CompanyName, JobTitle, Source, Notes</code>.
            </div>

            <div>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>

            {importPreview.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-gray-700">
                  Preview ({importPreview.length} leads detected):
                </div>
                <div className="border border-gray-200 rounded-xl overflow-x-auto max-h-48 text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 border-b">
                      <tr>
                        <th className="p-2">Name</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">Company</th>
                        <th className="p-2">Email</th>
                        <th className="p-2">Phone</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {importPreview.slice(0, 5).map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-2 font-medium">{row.name}</td>
                          <td className="p-2">{row.businessType}</td>
                          <td className="p-2">{row.companyName || '—'}</td>
                          <td className="p-2">{row.email || '—'}</td>
                          <td className="p-2">{row.phone || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || importPreview.length === 0}
                onClick={handleExecuteImport}
                className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition disabled:opacity-50"
              >
                {importing ? 'Importing...' : `Import ${importPreview.length} Leads`}
              </button>
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
}
