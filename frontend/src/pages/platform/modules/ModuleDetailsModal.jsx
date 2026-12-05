/**
 * frontend/src/pages/platform/modules/ModuleDetailsModal.jsx
 *
 * Detailed Drawer/Modal for viewing and configuring a CRM module definition:
 * - Module identity, code, category, industry, parent
 * - Core status & activation status
 * - Child features listing
 * - Active tenant usage list
 * - Inline metadata editing & status activation/deactivation actions
 */

import React, { useState } from 'react';
import {
  X,
  Shield,
  Layers,
  Building,
  CheckCircle2,
  XCircle,
  Edit2,
  Power,
  Users,
  AlertTriangle,
  FolderTree,
} from 'lucide-react';
import {
  activateModule,
  deactivateModule,
  updateModuleMetadata,
} from '../../../services/moduleService';

export default function ModuleDetailsModal({
  module,
  onClose,
  onModuleUpdated,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(module.name || '');
  const [description, setDescription] = useState(module.description || '');
  const [sortOrder, setSortOrder] = useState(module.sort_order || 0);

  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  if (!module) return null;

  const isCore = Boolean(module.is_core) || module.category_code === 'BASE';
  const industries = module.configuration?.industries || [];
  const children = module.children || [];
  const tenantUsage = module.tenant_usage || [];

  const handleSaveMetadata = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');
      const updated = await updateModuleMetadata(module.id, {
        name,
        description,
        sort_order: Number(sortOrder),
      });
      setIsEditing(false);
      if (onModuleUpdated) onModuleUpdated(updated);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save module metadata');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (isCore) return;

    if (module.active && !confirmDeactivate) {
      setConfirmDeactivate(true);
      return;
    }

    try {
      setActionLoading(true);
      setError('');
      let updated;
      if (module.active) {
        updated = await deactivateModule(module.id);
      } else {
        updated = await activateModule(module.id);
      }
      setConfirmDeactivate(false);
      if (onModuleUpdated) onModuleUpdated(updated);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Action failed');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <span className={`category-badge ${String(module.category_code || 'common').toLowerCase()}`}>
                {module.category_code || 'COMMON'}
              </span>
              {isCore && (
                <span className="badge-core">
                  <Shield size={12} /> Core Platform Module
                </span>
              )}
              {module.active ? (
                <span className="status-badge active">
                  <CheckCircle2 size={12} /> Active
                </span>
              ) : (
                <span className="status-badge inactive">
                  <XCircle size={12} /> Inactive
                </span>
              )}
            </div>
            <h2>{module.name}</h2>
            <code className="module-code">{module.code}</code>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body">
          {error && (
            <div className="alert-box error">
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}

          {confirmDeactivate && (
            <div className="alert-box error" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} />
                <strong>Confirm Deactivation</strong>
              </div>
              <p style={{ margin: 0, fontSize: '13px' }}>
                Are you sure you want to deactivate <strong>{module.name}</strong> globally?
                This module will become unavailable for tenants unless re-activated.
              </p>
              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  className="btn-action deactivate"
                  onClick={handleToggleActive}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Deactivating...' : 'Yes, Deactivate'}
                </button>
                <button
                  type="button"
                  className="btn-action"
                  onClick={() => setConfirmDeactivate(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {isEditing ? (
            <form onSubmit={handleSaveMetadata} className="detail-section">
              <div className="detail-section-title">Edit Metadata</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label className="detail-item-label" htmlFor="edit-name">Module Name</label>
                  <input
                    id="edit-name"
                    type="text"
                    className="search-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    style={{ paddingLeft: '12px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label className="detail-item-label" htmlFor="edit-desc">Description</label>
                  <textarea
                    id="edit-desc"
                    className="search-input"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ paddingLeft: '12px', marginTop: '4px', resize: 'vertical' }}
                  />
                </div>
                <div>
                  <label className="detail-item-label" htmlFor="edit-sort">Sort Order</label>
                  <input
                    id="edit-sort"
                    type="number"
                    className="search-input"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    style={{ paddingLeft: '12px', marginTop: '4px', maxWidth: '120px' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button type="button" className="btn-action" onClick={() => setIsEditing(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              {/* Basic Information */}
              <div className="detail-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div className="detail-section-title" style={{ margin: 0 }}>Specification Details</div>
                  <button
                    type="button"
                    className="btn-action"
                    onClick={() => setIsEditing(true)}
                    style={{ fontSize: '12px', padding: '4px 8px' }}
                  >
                    <Edit2 size={13} /> Edit
                  </button>
                </div>
                <p className="module-desc" style={{ marginBottom: '14px', fontSize: '14px', color: 'var(--pa-text-2, #334155)' }}>
                  {module.description || 'No description provided.'}
                </p>
                <div className="detail-grid">
                  <div>
                    <div className="detail-item-label">Category</div>
                    <div className="detail-item-value">{module.category_code || 'COMMON'}</div>
                  </div>
                  <div>
                    <div className="detail-item-label">Industry Sector</div>
                    <div className="detail-item-value">
                      {industries.length > 0
                        ? industries.map(i => i.charAt(0).toUpperCase() + i.slice(1)).join(', ')
                        : 'Cross-Industry Reusable'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Parent Module</div>
                    <div className="detail-item-value">
                      {module.parent_name ? `${module.parent_name} (${module.parent_code})` : 'Root Module'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Core/Mandatory Status</div>
                    <div className="detail-item-value">
                      {isCore ? 'Yes (Mandatory Core CRM)' : 'Standard Capability'}
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Tenant Deployments</div>
                    <div className="detail-item-value">
                      {module.tenant_count || tenantUsage.length} active tenants
                    </div>
                  </div>
                  <div>
                    <div className="detail-item-label">Sort Order</div>
                    <div className="detail-item-value">{module.sort_order ?? 0}</div>
                  </div>
                </div>
              </div>

              {/* Child Features */}
              {children.length > 0 && (
                <div className="detail-section">
                  <div className="detail-section-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FolderTree size={16} /> Child Features & Capabilities ({children.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {children.map((child) => (
                      <div key={child.id} className="child-feature-row">
                        <div className="child-info">
                          <span className="child-name">{child.name}</span>
                          <code className="module-code">{child.code}</code>
                          <span style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                            {child.description}
                          </span>
                        </div>
                        <span className={`status-badge ${child.active ? 'active' : 'inactive'}`}>
                          {child.active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Tenant Usage */}
              <div className="detail-section">
                <div className="detail-section-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Users size={16} /> Active Tenant Usage ({tenantUsage.length})
                </div>
                {tenantUsage.length === 0 ? (
                  <p style={{ color: 'var(--pa-text-3, #64748b)', fontSize: '13px', fontStyle: 'italic', margin: 0 }}>
                    This module is not currently assigned to any tenant workspace.
                  </p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="tenant-usage-table">
                      <thead>
                        <tr>
                          <th>Tenant / Company</th>
                          <th>Code</th>
                          <th>Industry</th>
                          <th>Source</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tenantUsage.map((usage) => (
                          <tr key={usage.tenant_id}>
                            <td style={{ fontWeight: 600 }}>{usage.tenant_name}</td>
                            <td><code>{usage.company_code}</code></td>
                            <td style={{ textTransform: 'capitalize' }}>{usage.industry_type || '—'}</td>
                            <td>
                              <span className={`badge-source ${usage.source || 'CUSTOM'}`}>
                                {usage.source || 'CUSTOM'}
                              </span>
                            </td>
                            <td>
                              <span className="status-badge active" style={{ fontSize: '11px', padding: '2px 8px' }}>
                                Enabled
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer">
          {isCore ? (
            <span style={{ color: 'var(--pa-text-3, #64748b)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', marginRight: 'auto' }}>
              <Shield size={14} color="#7c3aed" /> Required Core module — cannot be deactivated
            </span>
          ) : (
            <button
              type="button"
              className={`btn-action ${module.active ? 'deactivate' : 'activate'}`}
              onClick={handleToggleActive}
              disabled={actionLoading}
              style={{ marginRight: 'auto' }}
            >
              <Power size={14} />
              {module.active ? 'Deactivate Module' : 'Activate Module'}
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
