import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowUp, ArrowDown, Lock, Edit2, Trash2, Eye,
  AlertCircle, Plus, RefreshCw, X, ShieldAlert
} from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';
import { getCurrencySymbol } from '../LeadsPage';
import ConfirmDialog from './ConfirmDialog';

export default function LeadFormTab({
  canCustomizeForm = true,
  leadFormCurrencyCode = null,
  tenantCurrency, // legacy prop fallback
  onSchemaChanged = () => {}
}) {
  const activeCurrency = leadFormCurrencyCode || null;
  const [formFields, setFormFields] = useState([]);
  const [formActive, setFormActive] = useState(true);
  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [editingField, setEditingField] = useState(null);
  const [savingField, setSavingField] = useState(false);
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [newOptionValue, setNewOptionValue] = useState('');

  // Delete confirm dialog state
  const [deleteDialog, setDeleteDialog] = useState({
    isOpen: false,
    field: null,
    loading: false,
  });

  // Keyboard accessibility: Escape closes field modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (fieldModalOpen) setFieldModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fieldModalOpen]);

  const [fieldForm, setFieldForm] = useState({
    label: '',
    field_key: '',
    field_type: 'text',
    required: false,
    active: true,
    placeholder: '',
    help_text: '',
    options: []
  });

  const loadFormFieldsAndSettings = useCallback(async () => {
    try {
      const [fieldsRes, settingsRes] = await Promise.all([
        leadService.getFormFields().catch(() => ({ data: { data: [] } })),
        leadService.getFormSettings().catch(() => ({ data: { data: { active: true } } })),
      ]);
      const fData = fieldsRes.data?.data || fieldsRes.data;
      if (Array.isArray(fData)) setFormFields(fData);
      else if (Array.isArray(fData?.fields)) setFormFields(fData.fields);

      const sData = settingsRes.data?.data || settingsRes.data;
      if (sData && typeof sData.active === 'boolean') {
        setFormActive(sData.active);
      }
    } catch (err) {
      console.warn('Form fields loading partial failure:', err.message);
    }
  }, []);

  useEffect(() => {
    loadFormFieldsAndSettings();
  }, [loadFormFieldsAndSettings]);

  const handleToggleFormActive = async () => {
    try {
      const newActive = !formActive;
      await leadService.updateFormSettings({ active: newActive });
      setFormActive(newActive);
      toast.success(`Lead form is now ${newActive ? 'Active' : 'Deactivated'}`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update form status');
    }
  };

  const handleToggleFieldActive = async (field) => {
    if (field.is_fixed || field.is_platform_locked) {
      toast.warning('Platform fixed/locked fields cannot be deactivated');
      return;
    }
    try {
      await leadService.updateFormField(field.field_id, { active: !field.active });
      setFormFields(prev => prev.map(f => f.field_id === field.field_id ? { ...f, active: !field.active } : f));
      toast.success(`Field '${field.label}' ${!field.active ? 'activated' : 'deactivated'}`);
      onSchemaChanged();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to toggle field active status');
    }
  };

  const handleToggleFieldRequired = async (field) => {
    if (field.is_fixed && field.required) {
      toast.warning('Fixed required fields cannot be made optional');
      return;
    }
    if (field.is_platform_locked) {
      toast.warning('Platform locked fields cannot be modified');
      return;
    }
    try {
      await leadService.updateFormField(field.field_id, { required: !field.required });
      setFormFields(prev => prev.map(f => f.field_id === field.field_id ? { ...f, required: !field.required } : f));
      toast.success(`Field '${field.label}' is now ${!field.required ? 'required' : 'optional'}`);
      onSchemaChanged();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to toggle field required status');
    }
  };

  const handleMoveField = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= formFields.length) return;

    const newFields = [...formFields];
    const [moved] = newFields.splice(index, 1);
    newFields.splice(targetIndex, 0, moved);

    const orderPayload = newFields.map((f, idx) => ({
      field_id: f.field_id,
      display_order: idx + 1
    }));

    setFormFields(newFields);
    try {
      await leadService.reorderFormFields(orderPayload);
      toast.success('Field order updated');
      onSchemaChanged();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to reorder fields');
      loadFormFieldsAndSettings();
    }
  };

  const openAddFieldModal = () => {
    setEditingField(null);
    setFieldForm({
      label: '',
      field_key: '',
      field_type: 'text',
      required: false,
      active: true,
      placeholder: '',
      help_text: '',
      options: []
    });
    setNewOptionLabel('');
    setNewOptionValue('');
    setFieldModalOpen(true);
  };

  const openEditFieldModal = (field) => {
    setEditingField(field);
    setFieldForm({
      label: field.label || '',
      field_key: field.field_key || '',
      field_type: field.field_type || 'text',
      required: Boolean(field.required),
      active: field.active !== false,
      placeholder: field.placeholder || '',
      help_text: field.help_text || '',
      options: Array.isArray(field.options) ? field.options : []
    });
    setNewOptionLabel('');
    setNewOptionValue('');
    setFieldModalOpen(true);
  };

  const handleAddOption = () => {
    const val = (newOptionValue.trim() || newOptionLabel.trim()).replace(/\s+/g, '_').toLowerCase();
    const lbl = newOptionLabel.trim() || newOptionValue.trim();
    if (!val || !lbl) return;
    setFieldForm(prev => ({
      ...prev,
      options: [...(prev.options || []), { label: lbl, value: val }]
    }));
    setNewOptionLabel('');
    setNewOptionValue('');
  };

  const handleRemoveOption = (optIdx) => {
    setFieldForm(prev => ({
      ...prev,
      options: prev.options.filter((_, idx) => idx !== optIdx)
    }));
  };

  const handleSaveFieldForm = async (e) => {
    e.preventDefault();
    setSavingField(true);
    try {
      if (editingField) {
        await leadService.updateFormField(editingField.field_id, fieldForm);
        toast.success(`Field '${fieldForm.label}' updated successfully`);
      } else {
        const key = fieldForm.field_key.trim() || fieldForm.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        await leadService.createFormField({
          ...fieldForm,
          field_key: key
        });
        toast.success(`Custom field '${fieldForm.label}' created successfully`);
      }
      setFieldModalOpen(false);
      await loadFormFieldsAndSettings();
      await onSchemaChanged();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to save field');
    } finally {
      setSavingField(false);
    }
  };

  const handleDeleteField = (field) => {
    if (field.is_fixed || field.is_system || field.is_platform_locked) {
      toast.warning('System or platform-locked fields cannot be deleted');
      return;
    }
    setDeleteDialog({
      isOpen: true,
      field,
      loading: false,
    });
  };

  const confirmDeleteField = async () => {
    const field = deleteDialog.field;
    if (!field) return;
    setDeleteDialog((prev) => ({ ...prev, loading: true }));
    try {
      await leadService.deleteFormField(field.field_id);
      setDeleteDialog({ isOpen: false, field: null, loading: false });
      toast.success(`Field '${field.label}' deleted`);
      await loadFormFieldsAndSettings();
      await onSchemaChanged();
    } catch (err) {
      setDeleteDialog((prev) => ({ ...prev, loading: false }));
      toast.error(err.response?.data?.error?.message || 'Failed to delete field');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Form Controls */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-gray-900">Manual Lead Form Customization</h2>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${formActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
              {formActive ? 'Form Active' : 'Form Deactivated'}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Customize client form fields, manage required validations, and reorder manual intake sequence. Fixed system fields (Name, Email, Phone) are platform-locked.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Form Active Toggle */}
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 px-3 py-2 rounded-xl">
            <span className="text-xs font-medium text-gray-700">Form Active:</span>
            <button
              type="button"
              onClick={handleToggleFormActive}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 ${formActive ? 'bg-emerald-600 justify-end' : 'bg-gray-300 justify-start'}`}
              title="Toggle lead form intake active status"
            >
              <div className="bg-white w-4 h-4 rounded-full shadow-md transform transition" />
            </button>
          </div>

          {/* Add Custom Field Button */}
          <button
            type="button"
            onClick={openAddFieldModal}
            disabled={!canCustomizeForm}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${canCustomizeForm ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}
            title={canCustomizeForm ? 'Add custom field' : 'Lead form customization is restricted by Super Admin'}
          >
            <Plus size={16} />
            Add Custom Field
          </button>
        </div>
      </div>

      {!canCustomizeForm && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800 flex items-center gap-3">
          <ShieldAlert size={20} className="text-amber-600 flex-shrink-0" />
          <div>
            <strong>Customization Restricted:</strong> Super Admin has disabled manual lead form customization for this tenant workspace in Module Assignment. Fixed system fields remain active.
          </div>
        </div>
      )}

      {/* Two-Column Layout: Fields Management on Left, Live Preview on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Field Definitions Table */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900">Form Fields ({formFields.length})</h3>
              <p className="text-xs text-gray-500">Order, toggle visibility, requirement rules, and edit field properties.</p>
            </div>
            <button
              type="button"
              onClick={loadFormFieldsAndSettings}
              className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition"
              title="Refresh fields"
            >
              <RefreshCw size={15} />
            </button>
          </div>

          <div className="overflow-x-auto divide-y divide-gray-100">
            {formFields.length === 0 ? (
              <div className="p-8 text-center text-gray-400 text-sm">
                No field definitions found.
              </div>
            ) : (
              formFields.map((field, idx) => {
                const isLocked = field.is_fixed || field.is_platform_locked;
                return (
                  <div key={field.field_id || field.field_key} className="px-4 py-3 flex items-center justify-between hover:bg-gray-50/70 transition gap-2">
                    {/* Order Reorder Controls */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveField(idx, -1)}
                        className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                        title="Move Up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === formFields.length - 1}
                        onClick={() => handleMoveField(idx, 1)}
                        className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                        title="Move Down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <span className="text-xs font-mono text-gray-400 w-5 text-center">{idx + 1}</span>
                    </div>

                    {/* Field Info */}
                    <div className="flex-1 min-w-0 px-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-gray-800 truncate">{field.label}</span>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded border border-gray-200" title="Fixed/Platform-Locked Field">
                            <Lock size={10} /> Locked
                          </span>
                        )}
                        {field.is_system && !isLocked && (
                          <span className="text-[10px] font-medium bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                            System
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <code className="text-[11px] text-gray-500 font-mono">{field.field_key}</code>
                        <span className="text-gray-300">·</span>
                        <span className="text-[11px] font-medium text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded capitalize">
                          {field.field_type}
                        </span>
                      </div>
                    </div>

                    {/* Toggles: Required & Active */}
                    <div className="flex items-center gap-4">
                      {/* Required Toggle */}
                      <div className="flex items-center gap-1.5" title={isLocked && field.required ? 'Fixed required fields cannot be optional' : 'Toggle required'}>
                        <span className="text-[11px] text-gray-500">Req</span>
                        <button
                          type="button"
                          disabled={isLocked && field.required}
                          onClick={() => handleToggleFieldRequired(field)}
                          className={`w-7 h-4 flex items-center rounded-full p-0.5 transition ${field.required ? 'bg-blue-600 justify-end' : 'bg-gray-200 justify-start'} ${(isLocked && field.required) ? 'opacity-60 cursor-not-allowed' : ''}`}
                        >
                          <div className="bg-white w-3 h-3 rounded-full shadow" />
                        </button>
                      </div>

                      {/* Active Toggle */}
                      <div className="flex items-center gap-1.5" title={isLocked ? 'Locked fields cannot be deactivated' : 'Toggle active'}>
                        <span className="text-[11px] text-gray-500">Active</span>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => handleToggleFieldActive(field)}
                          className={`w-7 h-4 flex items-center rounded-full p-0.5 transition ${field.active ? 'bg-emerald-600 justify-end' : 'bg-gray-200 justify-start'} ${isLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                        >
                          <div className="bg-white w-3 h-3 rounded-full shadow" />
                        </button>
                      </div>

                      {/* Actions: Edit & Delete */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isLocked || !canCustomizeForm}
                          onClick={() => openEditFieldModal(field)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 disabled:opacity-30 disabled:cursor-not-allowed rounded transition"
                          title={isLocked ? 'Platform locked fields cannot be edited' : 'Edit field'}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isLocked || field.is_system || !canCustomizeForm}
                          onClick={() => handleDeleteField(field)}
                          className="p-1.5 text-gray-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed rounded transition"
                          title={isLocked || field.is_system ? 'System/locked fields cannot be deleted' : 'Delete field'}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Live Interactive Preview */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b pb-3">
            <div className="flex items-center gap-2">
              <Eye size={18} className="text-blue-600" />
              <h3 className="text-base font-bold text-gray-900">Live Form Preview</h3>
            </div>
            <span className="text-xs text-gray-400">Mock Interactive Display</span>
          </div>

          {!formActive && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle size={15} className="flex-shrink-0" />
              <span>The lead form is currently deactivated. Intake is closed.</span>
            </div>
          )}

          <div className="bg-gray-50/70 p-4 rounded-xl border border-gray-200 space-y-3.5 max-h-[600px] overflow-y-auto">
            {formFields.filter(f => f.active).length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-6">No active fields to preview.</p>
            ) : (
              formFields.filter(f => f.active).map(f => (
                <div key={f.field_key} className="space-y-1">
                  <label className="block text-xs font-semibold text-gray-700">
                    {f.label} {f.required && <span className="text-red-500">*</span>}
                  </label>

                  {f.field_type === 'textarea' ? (
                    <textarea
                      rows={2}
                      readOnly
                      placeholder={f.placeholder || 'Enter notes...'}
                      className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white focus:outline-none"
                    />
                  ) : f.field_type === 'select' ? (
                    <select
                      disabled
                      className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white text-gray-600 focus:outline-none"
                    >
                      <option value="">{f.placeholder || 'Select option...'}</option>
                      {(f.options || []).map((opt, i) => (
                        <option key={i}>{typeof opt === 'object' && opt !== null ? (opt.label || opt.value) : opt}</option>
                      ))}
                    </select>
                  ) : f.field_type === 'boolean' ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input type="checkbox" disabled className="w-3.5 h-3.5 rounded text-blue-600 border-gray-300" />
                      <span className="text-xs text-gray-600">{f.placeholder || f.label}</span>
                    </div>
                  ) : f.field_type === 'currency' ? (
                    <div className="relative">
                      {getCurrencySymbol(f.config?.currency_code || activeCurrency) ? (
                        <span className="absolute left-2.5 top-1.5 text-xs text-gray-400">
                          {getCurrencySymbol(f.config?.currency_code || activeCurrency)}
                        </span>
                      ) : null}
                      <input
                        type="number"
                        readOnly
                        placeholder={f.placeholder || '0.00'}
                        className={`w-full ${getCurrencySymbol(f.config?.currency_code || activeCurrency) ? 'pl-6 pr-3' : 'px-3'} py-1.5 border border-gray-300 rounded-lg text-xs bg-white focus:outline-none`}
                      />
                    </div>
                  ) : (
                    <input
                      type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'}
                      readOnly
                      placeholder={f.placeholder || `Enter ${f.label.toLowerCase()}...`}
                      className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white focus:outline-none"
                    />
                  )}
                  {f.help_text && <p className="text-[10px] text-gray-400">{f.help_text}</p>}
                </div>
              ))
            )}

            <button
              type="button"
              disabled
              className="w-full mt-3 py-2 bg-blue-600/80 text-white font-semibold text-xs rounded-lg shadow-sm cursor-default"
            >
              Submit Lead (Preview)
            </button>
          </div>
        </div>
      </div>

      {/* --- MODAL: Add / Edit Form Field --- */}
      {fieldModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-gray-900">
                {editingField ? `Edit Field: ${editingField.label}` : 'Add Custom Form Field'}
              </h3>
              <button
                type="button"
                onClick={() => setFieldModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveFieldForm} className="space-y-4">
              {/* Field Label */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Field Label <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fieldForm.label}
                  onChange={(e) => setFieldForm(p => ({ ...p, label: e.target.value }))}
                  placeholder="e.g. Budget Range, Preferred Contact Method"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              {/* Field Key (snake_case) */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Field Key (snake_case identifier)
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingField)}
                  value={fieldForm.field_key}
                  onChange={(e) => setFieldForm(p => ({ ...p, field_key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                  placeholder="e.g. budget_range (auto-generated from label if blank)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:bg-gray-100"
                />
                <p className="text-[11px] text-gray-400 mt-0.5">Used in API payload, integrations, and custom_fields jsonb store.</p>
              </div>

              {/* Field Type */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Field Type</label>
                <select
                  disabled={Boolean(editingField && editingField.is_fixed)}
                  value={fieldForm.field_type}
                  onChange={(e) => setFieldForm(p => ({ ...p, field_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:bg-gray-100"
                >
                  <option value="text">Text (Single-line)</option>
                  <option value="textarea">Textarea (Multi-line)</option>
                  <option value="number">Number</option>
                  <option value="currency">Currency</option>
                  <option value="date">Date</option>
                  <option value="select">Select Dropdown</option>
                  <option value="multi-select">Multi-Select Dropdown</option>
                  <option value="boolean">Boolean (Checkbox)</option>
                  <option value="url">Website URL</option>
                </select>
              </div>

              {/* Options Editor (for select and multi-select) */}
              {(fieldForm.field_type === 'select' || fieldForm.field_type === 'multi-select') && (
                <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-2">
                  <div className="text-xs font-semibold text-gray-700">Options Configuration</div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {(fieldForm.options || []).map((opt, oIdx) => (
                      <div key={oIdx} className="flex items-center justify-between bg-white px-2.5 py-1 rounded border border-gray-200 text-xs">
                        <span>{typeof opt === 'object' && opt !== null ? `${opt.label} (${opt.value})` : opt}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(oIdx)}
                          className="text-rose-500 hover:text-rose-700 p-0.5"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    {(fieldForm.options || []).length === 0 && (
                      <p className="text-[11px] text-gray-400 italic">No options added yet. Add at least one option.</p>
                    )}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Option Label (e.g. Low, High)"
                      value={newOptionLabel}
                      onChange={(e) => setNewOptionLabel(e.target.value)}
                      className="flex-1 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Value (e.g. low, high)"
                      value={newOptionValue}
                      onChange={(e) => setNewOptionValue(e.target.value)}
                      className="w-28 px-2 py-1 text-xs border border-gray-300 rounded font-mono focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddOption}
                      className="px-2.5 py-1 bg-gray-800 text-white rounded text-xs hover:bg-gray-900"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              {/* Placeholder & Help Text */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Placeholder</label>
                  <input
                    type="text"
                    value={fieldForm.placeholder}
                    onChange={(e) => setFieldForm(p => ({ ...p, placeholder: e.target.value }))}
                    placeholder="Input hint text"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Help Text</label>
                  <input
                    type="text"
                    value={fieldForm.help_text}
                    onChange={(e) => setFieldForm(p => ({ ...p, help_text: e.target.value }))}
                    placeholder="Guidance displayed below field"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Checkboxes: Required & Active */}
              <div className="flex items-center gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fieldForm.required}
                    onChange={(e) => setFieldForm(p => ({ ...p, required: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-gray-300"
                  />
                  <span className="text-xs font-medium text-gray-700">Required Field</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fieldForm.active}
                    onChange={(e) => setFieldForm(p => ({ ...p, active: e.target.checked }))}
                    className="w-4 h-4 rounded text-blue-600 border-gray-300"
                  />
                  <span className="text-xs font-medium text-gray-700">Active Status</span>
                </label>
              </div>

              {/* Footer */}
              <div className="flex justify-end gap-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setFieldModalOpen(false)}
                  className="px-4 py-2 border border-gray-300 rounded-xl text-sm text-gray-700 hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingField}
                  className="px-5 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition"
                >
                  {savingField ? 'Saving...' : editingField ? 'Update Field' : 'Create Field'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Destructive Confirm Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title="Delete Custom Field"
        message={`Are you sure you want to delete custom field '${deleteDialog.field?.label}'? Existing lead data for this field will be permanently removed.`}
        confirmText="Delete Field"
        confirmVariant="danger"
        loading={deleteDialog.loading}
        onConfirm={confirmDeleteField}
        onCancel={() => setDeleteDialog({ isOpen: false, field: null, loading: false })}
      />
    </div>
  );
}
