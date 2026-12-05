/**
 * frontend/src/features/calling/pages/PlatformCallingPage.jsx
 *
 * Super Admin -> Communication -> Calling.
 * Softphone Settings: Multi-Account TCN Management, Caller ID / Client SID Profiles,
 * Auto Dialer settings, and connected agent logins.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Building2,
  Headphones,
  PhoneCall,
  PhoneOutgoing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Info,
  Loader2,
  PauseCircle,
  Pencil,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useCallingStore } from '../store/useCallingStore';
import { SetupStatusPill } from '../components/CallingIntegrationCard';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Avatar } from '../../../components/ui/Avatar';
import '../calling.css';

// ── Modals ───────────────────────────────────────────────────────────────────

function AccountModal({ isOpen, onClose, initialData, onSave, isSaving, defaults, onReveal }) {
  const [form, setForm] = useState({
    name: '',
    clientId: '',
    clientSecret: '',
    fallbackRefreshToken: '',
    authUrl: defaults?.authUrl || 'https://auth.tcn.com/authorize',
    apiBaseUrl: defaults?.apiBaseUrl || 'https://api.bom.tcn.com',
    redirectUri: '',
    isDefault: false,
  });
  const [showSecret, setShowSecret] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);

  useEffect(() => {
    if (initialData) {
      setForm({
        name: initialData.name || '',
        clientId: initialData.clientId || '',
        clientSecret: '',
        fallbackRefreshToken: '',
        authUrl: initialData.authUrl || defaults?.authUrl || 'https://auth.tcn.com/authorize',
        apiBaseUrl: initialData.apiBaseUrl || defaults?.apiBaseUrl || 'https://api.bom.tcn.com',
        redirectUri: initialData.redirectUri || '',
        isDefault: Boolean(initialData.isDefault),
      });
    } else {
      setForm({
        name: '',
        clientId: '',
        clientSecret: '',
        fallbackRefreshToken: '',
        authUrl: defaults?.authUrl || 'https://auth.tcn.com/authorize',
        apiBaseUrl: defaults?.apiBaseUrl || 'https://api.bom.tcn.com',
        redirectUri: '',
        isDefault: false,
      });
    }
    setShowSecret(false);
    setShowToken(false);
  }, [initialData, defaults, isOpen]);

  if (!isOpen) return null;

  const update = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const toggleSecretReveal = async () => {
    if (!showSecret && initialData?.hasClientSecret && !form.clientSecret && onReveal) {
      try {
        setIsRevealing(true);
        const secrets = await onReveal(initialData.accountId);
        if (secrets?.clientSecret) {
          setForm((prev) => ({ ...prev, clientSecret: secrets.clientSecret }));
        }
      } catch (err) {
        toast.error('Could not reveal secret.');
      } finally {
        setIsRevealing(false);
      }
    }
    setShowSecret((prev) => !prev);
  };

  const toggleTokenReveal = async () => {
    if (!showToken && initialData?.hasFallbackRefreshToken && !form.fallbackRefreshToken && onReveal) {
      try {
        setIsRevealing(true);
        const secrets = await onReveal(initialData.accountId);
        if (secrets?.fallbackRefreshToken) {
          setForm((prev) => ({ ...prev, fallbackRefreshToken: secrets.fallbackRefreshToken }));
        }
      } catch (err) {
        toast.error('Could not reveal refresh token.');
      } finally {
        setIsRevealing(false);
      }
    }
    setShowToken((prev) => !prev);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Account Name is required.');
    if (!form.clientId.trim()) return toast.error('Client ID is required.');
    if (!initialData && !form.clientSecret.trim()) return toast.error('Client Secret is required.');
    onSave(form);
  };

  return (
    <div className="call-modal-overlay">
      <div className="call-modal">
        <div className="call-modal-head">
          <h3>
            <Phone size={18} style={{ color: 'var(--accent, #ea580c)' }} />
            {initialData ? 'Edit TCN Account' : 'Add TCN Account'}
          </h3>
          <button type="button" className="call-modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="call-modal-body">
            <div className="call-grid">
              <label className="call-field">
                <span className="call-field-label">Account Name *</span>
                <input
                  className="call-input"
                  value={form.name}
                  onChange={update('name')}
                  placeholder="e.g. Primary, Sales Business Unit"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">Client ID *</span>
                <input
                  className="call-input"
                  value={form.clientId}
                  onChange={update('clientId')}
                  placeholder="e.g. n37f85fou66o37ul"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">
                  Client Secret <span className="call-badge call-badge-yellow">Encrypted</span>
                </span>
                <div className="call-input-wrap">
                  <input
                    className="call-input"
                    type={showSecret ? 'text' : 'password'}
                    value={form.clientSecret}
                    onChange={update('clientSecret')}
                    placeholder={
                      initialData?.hasClientSecret
                        ? 'Saved securely — enter only to change'
                        : 'Enter client secret'
                    }
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="call-input-eye"
                    onClick={toggleSecretReveal}
                    title={showSecret ? 'Hide secret' : 'Show secret'}
                  >
                    {isRevealing ? (
                      <Loader2 size={15} className="call-spin" />
                    ) : showSecret ? (
                      <EyeOff size={15} />
                    ) : (
                      <Eye size={15} />
                    )}
                  </button>
                </div>
                <small>Client secret provided by Cleartouch / TCN.</small>
              </label>

              <label className="call-field">
                <span className="call-field-label">
                  Refresh Token <span className="call-badge call-badge-yellow">Encrypted</span>
                </span>
                <div className="call-input-wrap">
                  <input
                    className="call-input"
                    type={showToken ? 'text' : 'password'}
                    value={form.fallbackRefreshToken}
                    onChange={update('fallbackRefreshToken')}
                    placeholder={
                      initialData?.hasFallbackRefreshToken
                        ? 'Saved securely — enter only to change'
                        : 'Paste token or use Connect after saving'
                    }
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="call-input-eye"
                    onClick={toggleTokenReveal}
                    title={showToken ? 'Hide token' : 'Show token'}
                  >
                    {isRevealing ? (
                      <Loader2 size={15} className="call-spin" />
                    ) : showToken ? (
                      <EyeOff size={15} />
                    ) : (
                      <Eye size={15} />
                    )}
                  </button>
                </div>
                <small>Admin-level fallback token, used when an agent has no token of their own.</small>
              </label>

              <label className="call-field">
                <span className="call-field-label">Auth URL *</span>
                <input
                  className="call-input"
                  value={form.authUrl}
                  onChange={update('authUrl')}
                  placeholder="https://auth.tcn.com/authorize"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">API Base URL *</span>
                <input
                  className="call-input"
                  value={form.apiBaseUrl}
                  onChange={update('apiBaseUrl')}
                  placeholder="https://api.bom.tcn.com"
                  required
                />
              </label>

              <label className="call-field" style={{ gridColumn: '1 / -1' }}>
                <span className="call-field-label">Sign-in Return Address (Redirect URL)</span>
                <input
                  className="call-input"
                  value={form.redirectUri}
                  onChange={update('redirectUri')}
                  placeholder="e.g. https://educrm.insighttechnology.in/tcn/auth/relay"
                />
                <small>
                  Where TCN sends agents back after they sign in. Must exactly match the address TCN registered
                  for this Client ID. Leave blank to use this app's own address.
                </small>
              </label>
            </div>
          </div>

          <div className="call-modal-foot">
            <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>
            <button type="submit" className="call-btn call-btn-orange" disabled={isSaving}>
              {isSaving ? <Loader2 size={15} className="call-spin" /> : <Save size={15} />}
              {initialData ? 'Save Changes' : 'Add Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProfileModal({ isOpen, onClose, initialData, onSave, isSaving }) {
  const [form, setForm] = useState({
    name: '',
    callerId: '',
    clientSid: '',
    series: 'Standard',
    webhookSecret: '',
    isDefault: false,
  });

  useEffect(() => {
    if (initialData) {
      setForm({
        name: initialData.name || '',
        callerId: initialData.callerId || '',
        clientSid: initialData.clientSid || '',
        series: initialData.series || 'Standard',
        webhookSecret: '',
        isDefault: Boolean(initialData.isDefault),
      });
    } else {
      setForm({
        name: '',
        callerId: '',
        clientSid: '',
        series: 'Standard',
        webhookSecret: '',
        isDefault: false,
      });
    }
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const update = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Profile Name is required.');
    if (!form.callerId.trim()) return toast.error('Caller ID is required.');
    if (!form.clientSid.trim()) return toast.error('Client SID is required.');
    onSave(form);
  };

  return (
    <div className="call-modal-overlay">
      <div className="call-modal">
        <div className="call-modal-head">
          <h3>
            <Phone size={18} style={{ color: 'var(--accent, #ea580c)' }} />
            {initialData ? 'Edit Caller Profile' : 'Add Caller Profile'}
          </h3>
          <button type="button" className="call-modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="call-modal-body">
            <div className="call-grid">
              <label className="call-field">
                <span className="call-field-label">Profile Name *</span>
                <input
                  className="call-input"
                  value={form.name}
                  onChange={update('name')}
                  placeholder="e.g. Default or Sales Line"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">Caller ID (E.164 / local digits) *</span>
                <input
                  className="call-input"
                  value={form.callerId}
                  onChange={update('callerId')}
                  placeholder="e.g. 8834134466"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">Client SID *</span>
                <input
                  className="call-input"
                  value={form.clientSid}
                  onChange={update('clientSid')}
                  placeholder="e.g. 2003388"
                  required
                />
              </label>

              <label className="call-field">
                <span className="call-field-label">Series</span>
                <input
                  className="call-input"
                  value={form.series}
                  onChange={update('series')}
                  placeholder="e.g. Standard or 180"
                />
              </label>

              <label className="call-field full">
                <span className="call-field-label">
                  Webhook Secret <span style={{ fontWeight: 400, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span>
                </span>
                <input
                  className="call-input"
                  type="password"
                  value={form.webhookSecret}
                  onChange={update('webhookSecret')}
                  placeholder={
                    initialData?.hasWebhookSecret
                      ? 'Saved securely — enter only to replace'
                      : 'Secret provided by TCN for this caller ID'
                  }
                  autoComplete="new-password"
                />
              </label>

              <label className="call-field full" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
                  style={{ width: 16, height: 16 }}
                />
                <span>Set as default caller profile for this account</span>
              </label>
            </div>
          </div>

          <div className="call-modal-foot">
            <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={isSaving}>
              Cancel
            </button>
            <button type="submit" className="call-btn call-btn-orange" disabled={isSaving}>
              {isSaving ? <Loader2 size={15} className="call-spin" /> : <Save size={15} />}
              {initialData ? 'Save Changes' : 'Add Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Account Card Component ───────────────────────────────────────────────────

function AccountCard({
  account,
  onEdit,
  onDelete,
  onReconnect,
  onAddProfile,
  onEditProfile,
  onDeleteProfile,
  onSetDefaultProfile,
}) {
  const [expanded, setExpanded] = useState(true);
  const lines = account.lines || [];

  return (
    <article className="call-account-card">
      <div className="call-account-header" onClick={() => setExpanded((prev) => !prev)}>
        <div className="call-account-title-area">
          <div className="call-account-chevron">
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
          <div>
            <div className="call-account-name-group">
              <span className="call-account-name">{account.name}</span>
              {account.isDefault && <span className="call-badge call-badge-orange">Default</span>}
              <span className="call-badge call-badge-green">Connected</span>
            </div>
            <div className="call-account-subtitle">
              <span>Client ID: <code style={{ color: 'var(--pa-text-2, #334155)' }}>{account.clientId}</code></span>
              <span title="Sign-in return address (Redirect URL)">
                Redirect: <code style={{ color: 'var(--pa-text-2, #334155)' }}>{account.redirectUri || 'This app (default)'}</code>
              </span>
              <span>{account.connectedAgentsCount || 0} agents connected</span>
              <span>{lines.length} caller {lines.length === 1 ? 'profile' : 'profiles'}</span>
            </div>
          </div>
        </div>

        <div className="call-account-header-actions" onClick={(e) => e.stopPropagation()}>
          <span className="call-badge call-badge-green" style={{ textTransform: 'capitalize' }}>
            {account.status || 'Active'}
          </span>
          <button
            type="button"
            className="call-btn call-btn-green-outline call-btn-sm"
            onClick={() => onReconnect(account)}
            title="Reconnect TCN Softphone"
          >
            <RefreshCw size={12} /> Reconnect
          </button>
          <button
            type="button"
            className="call-icon-btn"
            onClick={() => onEdit(account)}
            title="Edit Account"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="call-icon-btn danger"
            onClick={() => onDelete(account)}
            title="Delete Account"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="call-account-body">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <h4 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--pa-text-2, #334155)' }}>
              Caller ID / Client SID Profiles
            </h4>
            <button
              type="button"
              className="call-btn call-btn-orange-outline call-btn-sm"
              onClick={() => onAddProfile(account)}
            >
              <Plus size={13} /> Add Profile
            </button>
          </div>

          {lines.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '24px 16px',
                background: 'var(--pa-surface-1, #fff)',
                borderRadius: 8,
                border: '1px dashed var(--pa-line-3, #cbd5e1)',
                color: 'var(--pa-text-3, #64748b)',
                fontSize: 12.5,
              }}
            >
              No caller profiles under this account yet. Click <b>+ Add Profile</b> to add one.
            </div>
          ) : (
            <div style={{ overflowX: 'auto', background: 'var(--pa-surface-1, #fff)', borderRadius: 8, border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
              <table className="call-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th>NAME</th>
                    <th>CALLER ID</th>
                    <th>CLIENT SID</th>
                    <th>SERIES</th>
                    <th>WEBHOOK SECRET</th>
                    <th>STATUS</th>
                    <th style={{ textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.lineId}>
                      <td style={{ fontWeight: 600 }}>
                        {line.name}
                        {line.isDefault && (
                          <span className="call-badge call-badge-orange" style={{ marginLeft: 8 }}>
                            Default
                          </span>
                        )}
                      </td>
                      <td><code>{line.callerId}</code></td>
                      <td><code>{line.clientSid}</code></td>
                      <td><span style={{ color: 'var(--pa-text-2, #475569)' }}>{line.series || 'Standard'}</span></td>
                      <td>
                        {line.hasWebhookSecret ? (
                          <span className="call-badge call-badge-green">Set</span>
                        ) : (
                          <span className="call-badge call-badge-gray">Not set</span>
                        )}
                      </td>
                      <td>
                        <span className={`call-badge ${line.isActive ? 'call-badge-green' : 'call-badge-gray'}`}>
                          {line.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          {!line.isDefault && (
                            <button
                              type="button"
                              className="call-btn call-btn-light call-btn-sm"
                              onClick={() => onSetDefaultProfile(line.lineId)}
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            className="call-icon-btn"
                            onClick={() => onEditProfile(line, account)}
                            title="Edit Profile"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="call-icon-btn danger"
                            onClick={() => onDeleteProfile(line.lineId)}
                            title="Delete Profile"
                          >
                            <Trash2 size={12} />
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
      )}
    </article>
  );
}

// ── TCN Accounts Tab (Main Reference View) ───────────────────────────────────

function TcnAccountsTab() {
  const {
    setup,
    isSaving,
    addAccount,
    updateAccount,
    removeAccount,
    revealAccountSecrets,
    addLine,
    updateLine,
    removeLine,
    setDefaultLine,
    startConnect,
  } = useCallingStore();

  const [accountModal, setAccountModal] = useState({ open: false, data: null });
  const [profileModal, setProfileModal] = useState({ open: false, accountId: null, data: null });
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(null);
  const [confirmDeleteLine, setConfirmDeleteLine] = useState(null);

  const accounts = setup.accounts || [];

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Address copied to clipboard.');
    } catch {
      toast.error('Could not copy.');
    }
  };

  const handleSaveAccount = async (form) => {
    let result;
    if (accountModal.data) {
      result = await updateAccount(accountModal.data.accountId, form);
    } else {
      result = await addAccount(form);
    }
    if (result.success) {
      toast.success(accountModal.data ? 'TCN Account updated.' : 'TCN Account created.');
      setAccountModal({ open: false, data: null });
    } else {
      toast.error(result.error);
    }
  };

  const handleDeleteAccount = async () => {
    if (!confirmDeleteAccount) return;
    const result = await removeAccount(confirmDeleteAccount.accountId);
    setConfirmDeleteAccount(null);
    if (result.success) {
      toast.success('TCN Account deleted.');
    } else {
      toast.error(result.error);
    }
  };

  const handleSaveProfile = async (form) => {
    let result;
    if (profileModal.data) {
      result = await updateLine(profileModal.data.lineId, {
        ...form,
        accountId: profileModal.accountId,
      });
    } else {
      result = await addLine({
        ...form,
        accountId: profileModal.accountId,
      });
    }
    if (result.success) {
      toast.success(profileModal.data ? 'Caller profile updated.' : 'Caller profile added.');
      setProfileModal({ open: false, accountId: null, data: null });
    } else {
      toast.error(result.error);
    }
  };

  const handleDeleteProfile = async () => {
    if (!confirmDeleteLine) return;
    const result = await removeLine(confirmDeleteLine);
    setConfirmDeleteLine(null);
    if (result.success) {
      toast.success('Caller profile deleted.');
    } else {
      toast.error(result.error);
    }
  };

  const handleSetDefaultProfile = async (lineId) => {
    const result = await setDefaultLine(lineId);
    if (result.success) {
      toast.success('Default profile updated.');
    } else {
      toast.error(result.error);
    }
  };

  const handleReconnect = async (account) => {
    const firstLine = account.lines?.[0];
    if (!firstLine) {
      return toast.info('Add a caller profile first to connect softphone lines.');
    }
    try {
      const res = await startConnect(firstLine.lineId);
      if (res?.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'width=700,height=800');
        toast.info('TCN sign-in window opened.');
      }
    } catch (err) {
      toast.error('Could not initiate softphone sign-in.');
    }
  };

  return (
    <div className="call-section">
      {/* Webhook Notice Banner */}
      <div className="call-notice tone-blue" style={{ background: 'var(--pa-fill-1, #f8fafc)', border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
        <Info size={18} style={{ color: 'var(--pa-accent-fg, #2563eb)', marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, color: 'var(--pa-text-1, #1e293b)', marginBottom: 4 }}>
            Webhook URL for call results &amp; recordings — register with every Caller ID / Client SID:
          </div>
          <div className="call-copy" style={{ background: 'var(--pa-surface-1, #fff)', border: '1px solid var(--pa-line-3, #cbd5e1)' }}>
            <code style={{ fontSize: 12, color: 'var(--pa-text-1, #1e293b)' }}>{setup.webhookUrls?.callResult}</code>
            <button
              type="button"
              className="call-btn call-btn-light call-btn-sm"
              onClick={() => copy(setup.webhookUrls?.callResult)}
            >
              <Copy size={12} /> Copy
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--pa-text-3, #64748b)', marginTop: 4 }}>
            TCN issues a separate webhook secret per Caller ID / Client SID — set each below so signatures verify.
          </div>
        </div>
      </div>

      {/* Header with "+ Add TCN Account" Button */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Phone size={16} style={{ color: 'var(--accent, #ea580c)' }} />
            TCN Accounts
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--pa-text-3, #64748b)' }}>
            One or more TCN Client ID/Secret credential sets, each with its own Caller ID / Client SID profiles.
          </p>
        </div>
        <button
          type="button"
          className="call-btn call-btn-orange"
          onClick={() => setAccountModal({ open: true, data: null })}
        >
          <Plus size={15} /> Add TCN Account
        </button>
      </div>

      {/* Accounts List */}
      {accounts.length === 0 ? (
        <div className="call-empty" style={{ background: 'var(--pa-surface-1, #fff)', borderRadius: 12, border: '1px dashed var(--pa-line-3, #cbd5e1)' }}>
          <Phone size={28} style={{ color: 'var(--pa-text-4, #94a3b8)' }} />
          <strong>No TCN Accounts Configured</strong>
          <span>Add your company's TCN credentials to enable softphone calling.</span>
          <button
            type="button"
            className="call-btn call-btn-orange"
            style={{ marginTop: 8 }}
            onClick={() => setAccountModal({ open: true, data: null })}
          >
            <Plus size={14} /> Add TCN Account
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {accounts.map((acc) => (
            <AccountCard
              key={acc.accountId}
              account={acc}
              onEdit={(account) => setAccountModal({ open: true, data: account })}
              onDelete={(account) => setConfirmDeleteAccount(account)}
              onReconnect={handleReconnect}
              onAddProfile={(account) => setProfileModal({ open: true, accountId: account.accountId, data: null })}
              onEditProfile={(line, account) =>
                setProfileModal({ open: true, accountId: account.accountId, data: line })
              }
              onDeleteProfile={(lineId) => setConfirmDeleteLine(lineId)}
              onSetDefaultProfile={handleSetDefaultProfile}
            />
          ))}
        </div>
      )}

      {/* Account Modal */}
      <AccountModal
        isOpen={accountModal.open}
        onClose={() => setAccountModal({ open: false, data: null })}
        initialData={accountModal.data}
        onSave={handleSaveAccount}
        isSaving={isSaving}
        defaults={setup.defaults}
        onReveal={revealAccountSecrets}
      />

      {/* Profile Modal */}
      <ProfileModal
        isOpen={profileModal.open}
        onClose={() => setProfileModal({ open: false, accountId: null, data: null })}
        accountId={profileModal.accountId}
        initialData={profileModal.data}
        onSave={handleSaveProfile}
        isSaving={isSaving}
      />

      {/* Confirm Delete Account Dialog */}
      <ConfirmDialog
        open={Boolean(confirmDeleteAccount)}
        tone="danger"
        title="Delete TCN Account?"
        confirmLabel="Delete Account"
        loading={isSaving}
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDeleteAccount(null)}
      >
        Are you sure you want to delete account "{confirmDeleteAccount?.name}"? Associated caller profiles will be re-assigned or removed.
      </ConfirmDialog>

      {/* Confirm Delete Line Dialog */}
      <ConfirmDialog
        open={Boolean(confirmDeleteLine)}
        tone="danger"
        title="Delete Caller Profile?"
        confirmLabel="Delete"
        loading={isSaving}
        onConfirm={handleDeleteProfile}
        onCancel={() => setConfirmDeleteLine(null)}
      >
        Are you sure you want to delete this caller profile? Team members using this profile will need to switch.
      </ConfirmDialog>
    </div>
  );
}

// ── Auto Dialer Tab ──────────────────────────────────────────────────────────

function DialerTab() {
  const { setup, isSaving, saveDialerSettings } = useCallingStore();
  const d = setup.dialer || {};
  const [form, setForm] = useState({
    token: '',
    importTemplate: '',
    scheduleTemplate: '',
    country: '',
    columns: '',
    backofficeUrl: '',
  });

  useEffect(() => {
    setForm({
      token: '',
      importTemplate: d.importTemplate || '',
      scheduleTemplate: d.scheduleTemplate || '',
      country: d.country || '',
      columns: d.columns || 'Phone Number,Customer Name,Lead Code',
      backofficeUrl: d.backofficeUrl || 'https://sg.tcnp3.com/backoffice',
    });
  }, [setup.tenant.tenantId, d.importTemplate, d.scheduleTemplate, d.country, d.columns, d.backofficeUrl]);

  const update = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const result = await saveDialerSettings({ ...form, token: form.token.trim() });
    if (result.success) toast.success('Auto dialer settings saved.');
    else toast.error(result.error);
  };

  return (
    <form className="call-section" onSubmit={submit}>
      <div className="call-notice tone-blue">
        <AlertCircle size={16} />
        <span>
          The auto dialer calls a list of leads for the team and connects answered calls to whoever is online.
          It uses its own long-lived token from Cleartouch (the agent sign-in does not work for it).
        </span>
      </div>
      <div className="call-grid">
        <label className="call-field full">
          Auto dialer token
          <input
            className="call-input"
            type="password"
            value={form.token}
            onChange={update('token')}
            autoComplete="new-password"
            placeholder={d.hasToken ? 'Saved securely — enter only to replace' : 'Lead Drip access token from Cleartouch'}
          />
        </label>
        <label className="call-field">
          Import template number
          <input className="call-input" value={form.importTemplate} onChange={update('importTemplate')} placeholder="From TCN" />
        </label>
        <label className="call-field">
          Schedule template number
          <input className="call-input" value={form.scheduleTemplate} onChange={update('scheduleTemplate')} placeholder="From TCN" />
        </label>
        <label className="call-field">
          Country
          <input className="call-input" value={form.country} onChange={update('country')} placeholder="As TCN expects, e.g. India" />
        </label>
        <label className="call-field">
          Columns in the import template
          <input className="call-input" value={form.columns} onChange={update('columns')} />
          <small>Must match the template exactly, in order.</small>
        </label>
        <label className="call-field full">
          Back office address
          <input className="call-input" value={form.backofficeUrl} onChange={update('backofficeUrl')} />
        </label>
      </div>
      <div className="call-actions">
        <button type="submit" className="call-btn call-btn-orange" disabled={isSaving}>
          {isSaving ? <Loader2 size={15} className="call-spin" /> : <Save size={15} />} Save
        </button>
      </div>
    </form>
  );
}

// ── User Softphone Configuration Modal (Matching Reference Screen) ────────────

function UserSoftphoneModal({ isOpen, onClose, user }) {
  const { getUserSoftphone, saveUserSoftphone, connectUserLine, loadTenantUsers } = useCallingStore();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectingLineId, setConnectingLineId] = useState(null);
  const [lines, setLines] = useState([]);
  const [userInfo, setUserInfo] = useState(null);

  const targetUserId = user?.userId || user?.id;

  const loadData = () => {
    if (!targetUserId) return;
    setLoading(true);
    getUserSoftphone(targetUserId)
      .then((data) => {
        setUserInfo(data.user || user);
        setLines(
          (data.accounts || []).map((acc) => ({
            lineId: acc.lineId,
            accountId: acc.accountId,
            accountName: acc.accountName || 'Default',
            profileName: acc.lineName || acc.profileName || 'Line',
            callerId: acc.callerId || '',
            clientSid: acc.clientSid || '',
            series: acc.series || 'Standard',
            softphoneUsername: acc.softphoneUsername || '',
            agentSid: acc.agentSid || '',
            huntGroupSid: acc.huntGroupSid || '',
            extension: acc.extensionNumber || acc.extension || '',
            isConnected: Boolean(acc.isConnected || acc.hasToken),
            signedIn: Boolean(acc.signedIn),
            needsReconnect: Boolean(acc.needsReconnect),
          }))
        );
      })
      .catch((err) => {
        toast.error(err.message || 'Could not load user softphone details.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    loadData();
  }, [isOpen, targetUserId]);

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    const handleMsg = (e) => {
      if (e.data?.type === 'TCN_CONNECTED') {
        if (e.data.success) {
          toast.success('TCN authorization successful! Line connected.');
        } else {
          toast.error('TCN authorization did not complete.');
        }
        loadData();
        loadTenantUsers();
      }
    };
    window.addEventListener('message', handleMsg);
    return () => window.removeEventListener('message', handleMsg);
  }, [isOpen, targetUserId]);

  const handleChange = (lineId, field, value) => {
    setLines((prev) =>
      prev.map((l) => (l.lineId === lineId ? { ...l, [field]: value } : l))
    );
  };

  const handleConnect = async (line) => {
    setConnectingLineId(line.lineId);
    try {
      const res = await connectUserLine(targetUserId, line.lineId);
      if (res?.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'width=600,height=750');
        toast.info('TCN authorization opened in a new window.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Could not start TCN connection.');
    } finally {
      setConnectingLineId(null);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        accounts: lines.map((l) => ({
          lineId: l.lineId,
          softphoneUsername: l.softphoneUsername,
          // Values from the TCN sign-in are kept as they are.
          ...(l.signedIn ? {} : { agentSid: l.agentSid, huntGroupSid: l.huntGroupSid }),
          extensionNumber: l.extension,
        })),
      };
      await saveUserSoftphone(targetUserId, payload);
      toast.success('Softphone configuration saved successfully.');
      loadTenantUsers();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Could not save softphone settings.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="call-modal-overlay">
      <div className="call-modal" style={{ width: '100%', maxWidth: 740, height: '90vh', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        <div className="call-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: 'var(--pa-accent-tint, #ffedd5)',
                color: 'var(--pa-accent-fg, #ea580c)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: 14,
              }}
            >
              {(userInfo?.name || user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                {userInfo?.name || user?.name || 'User'}
                <span
                  className="call-badge"
                  style={{
                    marginLeft: 8,
                    fontSize: 11,
                    background: 'var(--pa-fill-2, #f1f5f9)',
                    color: 'var(--pa-text-2, #475569)',
                    textTransform: 'capitalize',
                  }}
                >
                  {userInfo?.roleName || userInfo?.role || user?.roleName || user?.role || 'Member'}
                </span>
              </h3>
              <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
                {userInfo?.email || user?.email}
              </div>
            </div>
          </div>
          <button type="button" className="call-modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="call-modal-body" style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 36px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15, color: 'var(--pa-text-1, #0f172a)' }}>
              <Phone size={16} style={{ color: 'var(--pa-accent-fg, #ea580c)' }} />
              Softphone Accounts
            </div>

            <div className="call-softphone-note">
              TCN issues a separate Agent ID / Hunt Group / Extension for every Caller ID (Client SID) — so this agent must be connected once per Caller ID below, even if two Caller IDs share the same TCN account. Agent ID and Hunt Group are fetched automatically on connect. To add another Caller ID to choose from here, create it first via TCN Accounts.
            </div>

            {loading ? (
              <div className="call-loading">
                <Loader2 size={24} className="spin" /> Loading softphone lines...
              </div>
            ) : lines.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '24px 16px',
                  background: 'var(--pa-surface-1, #fff)',
                  borderRadius: 8,
                  border: '1px dashed var(--pa-line-3, #cbd5e1)',
                  color: 'var(--pa-text-3, #64748b)',
                  fontSize: 13,
                }}
              >
                No active caller profiles found for this company. Please add TCN accounts and Caller ID profiles first.
              </div>
            ) : (
              lines.map((line) => (
                <div key={line.lineId} className="call-softphone-card">
                  <div className="call-softphone-card-head">
                    <div>
                      <div className="call-softphone-card-title">
                        {line.accountName} · {line.profileName}
                      </div>
                      <div className="call-softphone-card-sub">
                        Caller ID: <strong>{line.callerId}</strong> &nbsp;•&nbsp; Client SID: <strong>{line.clientSid}</strong>
                        {line.series ? ` • Series: ${line.series}` : ''}
                      </div>
                    </div>
                    <div>
                      {line.isConnected ? (
                        line.needsReconnect ? (
                          <span className="call-badge call-badge-yellow">Needs reconnect</span>
                        ) : (
                          <span className="call-badge call-badge-green">Connected</span>
                        )
                      ) : (
                        <span className="call-badge call-badge-gray">Not Connected</span>
                      )}
                    </div>
                  </div>

                  <div className="call-softphone-grid">
                    <div className="call-field">
                      <label className="call-field-label">Softphone Username (optional override)</label>
                      <input
                        type="text"
                        className="call-input"
                        placeholder="agent@company.com"
                        value={line.softphoneUsername}
                        onChange={(e) => handleChange(line.lineId, 'softphoneUsername', e.target.value)}
                      />
                    </div>

                    <div className="call-field">
                      <label className="call-field-label">
                        Agent ID {line.signedIn ? '(from TCN)' : '(filled in when they sign in to TCN)'}
                      </label>
                      <input
                        type="text"
                        className="call-input"
                        placeholder="Filled in after TCN sign-in"
                        value={line.agentSid}
                        readOnly={line.signedIn}
                        style={line.signedIn ? { background: 'var(--pa-fill-1, #f8fafc)', color: 'var(--pa-text-2, #475569)', cursor: 'not-allowed' } : undefined}
                        title={line.signedIn ? 'Set by TCN when this person signed in. Sign in again to update it.' : undefined}
                        onChange={(e) => handleChange(line.lineId, 'agentSid', e.target.value)}
                      />
                    </div>

                    <div className="call-field">
                      <label className="call-field-label">
                        Hunt Group ID {line.signedIn ? '(from TCN)' : '(filled in when they sign in to TCN)'}
                      </label>
                      <input
                        type="text"
                        className="call-input"
                        placeholder="Filled in after TCN sign-in"
                        value={line.huntGroupSid}
                        readOnly={line.signedIn}
                        style={line.signedIn ? { background: 'var(--pa-fill-1, #f8fafc)', color: 'var(--pa-text-2, #475569)', cursor: 'not-allowed' } : undefined}
                        title={line.signedIn ? 'Set by TCN when this person signed in. Sign in again to update it.' : undefined}
                        onChange={(e) => handleChange(line.lineId, 'huntGroupSid', e.target.value)}
                      />
                    </div>

                    <div className="call-field">
                      <label className="call-field-label">Extension Number</label>
                      <input
                        type="text"
                        className="call-input"
                        placeholder="e.g. 006"
                        value={line.extension}
                        onChange={(e) => handleChange(line.lineId, 'extension', e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-start', paddingTop: 6 }}>
                    <button
                      type="button"
                      className={`call-btn-connect ${line.isConnected ? 'is-connected' : ''}`}
                      onClick={() => handleConnect(line)}
                      disabled={connectingLineId === line.lineId}
                    >
                      {connectingLineId === line.lineId ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      <span>
                        {line.isConnected
                          ? `Reconnect "${line.profileName}"`
                          : `Connect "${line.profileName}"`}
                      </span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="call-modal-foot">
            <button type="button" className="call-btn call-btn-outline" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="call-btn call-btn-orange" disabled={saving || loading}>
              {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Tenant Users Tab (View & Configure Tenant Users' Softphone Logins) ────────

function TenantUsersTab({ onConfigureUser }) {
  const { tenantUsers, isLoadingTenantUsers, selectedTenantId, loadTenantUsers } = useCallingStore();
  const [search, setSearch] = useState('');

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tenantUsers;
    return tenantUsers.filter(
      (u) =>
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        (u.roleName || u.role)?.toLowerCase().includes(q)
    );
  }, [tenantUsers, search]);

  return (
    <div className="call-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="call-input-wrap" style={{ width: 320 }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--pa-text-4, #94a3b8)' }} />
            <input
              type="text"
              className="call-input"
              placeholder="Filter users by name, email, or role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 34, height: 36 }}
            />
          </div>
          <button
            type="button"
            className="call-btn call-btn-outline call-btn-sm"
            onClick={() => loadTenantUsers(selectedTenantId)}
            title="Refresh Users"
          >
            <RefreshCw size={13} className={isLoadingTenantUsers ? 'spin' : ''} />
          </button>
        </div>
        <span style={{ fontSize: 13, color: 'var(--pa-text-3, #64748b)' }}>
          {filteredUsers.length} {filteredUsers.length === 1 ? 'user' : 'users'}
        </span>
      </div>

      {isLoadingTenantUsers && !tenantUsers.length ? (
        <div className="call-loading">
          <Loader2 size={24} className="spin" /> Loading tenant users...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="call-empty" style={{ background: 'var(--pa-surface-1, #fff)', borderRadius: 12, border: '1px dashed var(--pa-line-3, #cbd5e1)' }}>
          <Users size={26} />
          <strong>No users found</strong>
          <span>{search ? 'Try clearing your search query.' : 'This company has not created any users in their portal yet.'}</span>
        </div>
      ) : (
        <div style={{ background: 'var(--pa-surface-1, #fff)', borderRadius: 8, border: '1px solid var(--pa-line-2, #e2e8f0)', overflowX: 'auto' }}>
          <table className="call-table">
            <thead>
              <tr>
                <th>USER</th>
                <th>ROLE</th>
                <th>STATUS</th>
                <th>SOFTPHONE ACCOUNTS</th>
                <th style={{ textAlign: 'right' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const conns = u.lines || u.connections || [];
                const targetId = u.userId || u.id;
                return (
                  <tr key={targetId}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            background: 'var(--pa-fill-2, #f1f5f9)',
                            color: 'var(--pa-text-2, #475569)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: 13,
                          }}
                        >
                          {(u.name || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--pa-text-1, #0f172a)' }}>{u.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="call-badge" style={{ background: 'var(--pa-fill-2, #f1f5f9)', color: 'var(--pa-text-2, #334155)', textTransform: 'capitalize' }}>
                        {u.roleName || u.role || 'Member'}
                      </span>
                    </td>
                    <td>
                      <span className={`call-badge ${u.status === 'active' ? 'call-badge-green' : 'call-badge-gray'}`}>
                        {u.status || 'Active'}
                      </span>
                    </td>
                    <td>
                      {conns.length === 0 ? (
                        <span style={{ fontSize: 12, color: 'var(--pa-text-4, #94a3b8)' }}>Not configured</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {conns.map((c) => (
                            <span
                              key={c.lineId}
                              className={`call-badge ${c.isConnected ? (c.needsReconnect ? 'call-badge-yellow' : 'call-badge-green') : 'call-badge-gray'}`}
                              title={`Caller ID: ${c.callerId} | SID: ${c.clientSid}`}
                            >
                              {c.name || c.lineName}: {c.isConnected ? (c.needsReconnect ? 'Reconnect' : 'Connected') : 'Pending'}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="call-btn call-btn-outline call-btn-sm"
                        onClick={() => onConfigureUser(u)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Settings size={13} /> Configure
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Connected Team Tab ───────────────────────────────────────────────────────

function TeamTab() {
  const { setup } = useCallingStore();
  const lineNames = Object.fromEntries(setup.lines.map((l) => [l.lineId, l.name]));

  if (!setup.agents.length) {
    return (
      <div className="call-empty" style={{ background: 'var(--pa-surface-1, #fff)', borderRadius: 12, border: '1px dashed var(--pa-line-3, #cbd5e1)' }}>
        <Phone size={26} />
        <strong>Nobody has connected yet</strong>
        <span>Team members connect their own TCN login from My Profile once Calling is active.</span>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--pa-surface-1, #fff)', borderRadius: 8, border: '1px solid var(--pa-line-2, #e2e8f0)', overflowX: 'auto' }}>
      <table className="call-table">
        <thead>
          <tr>
            <th>TEAM MEMBER</th>
            <th>LINE</th>
            <th>TCN AGENT</th>
            <th>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {setup.agents.map((a) => (
            <tr key={`${a.userId}-${a.lineId}`}>
              <td>
                <span style={{ fontWeight: 600 }}>{a.name}</span>
                <br />
                <small style={{ color: 'var(--pa-text-4, #94a3b8)' }}>{a.email}</small>
              </td>
              <td>{lineNames[a.lineId] || '—'}</td>
              <td><code>{a.agentSid || '—'}</code></td>
              <td>
                {a.needsReconnect ? (
                  <span className="call-badge call-badge-yellow">Needs reconnect</span>
                ) : (
                  <span className="call-badge call-badge-green">Connected</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STEPS = [
  'Turn on Communication → Calling and TCN for the company in Module Assignment.',
  'Add one or more TCN Accounts with the Client ID, Client Secret, Auth URL, and API Base URL.',
  'Under each account, add the Caller ID / Client SID profile(s). Give TCN the webhook URL displayed above.',
  'The company admin turns on Calling from Settings → Integrations.',
  'Each team member connects their own TCN login from My Profile (or the account-level fallback token is used), then goes online from the phone button at the top.',
];

// ── Main Page Component ──────────────────────────────────────────────────────
//
// Layout: a horizontal company strip (search + cards) above a workspace with a
// feature rail (Figma 995 "call analytics" rail) and the selected feature.

const FEATURES = [
  { key: 'tcn', icon: Phone, label: 'TCN accounts', hint: 'Credentials and caller profiles' },
  { key: 'users', icon: Users, label: 'Tenant users', hint: 'Per-user softphone logins' },
  { key: 'dialer', icon: PhoneOutgoing, label: 'Auto dialer', hint: 'Lead Drip token and templates' },
  { key: 'team', icon: Headphones, label: 'Connected team', hint: 'Agents signed in to lines' },
  { key: 'guide', icon: BookOpen, label: 'How setup works', hint: 'Five steps per company' },
];

export default function PlatformCallingPage() {
  const {
    tenants,
    selectedTenantId,
    setup,
    tenantUsers,
    isLoadingTenants,
    isLoadingSetup,
    isSaving,
    setupError,
    loadSetupPage,
    selectTenant,
    setPaused,
  } = useCallingStore();

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('tcn');
  const [selectedUser, setSelectedUser] = useState(null);
  const [userModalOpen, setUserModalOpen] = useState(false);

  useEffect(() => {
    loadSetupPage();
  }, [loadSetupPage]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? tenants.filter((t) => `${t.tenantName} ${t.companyCode}`.toLowerCase().includes(term))
      : tenants;
  }, [tenants, search]);

  const totals = useMemo(() => ({
    on: tenants.filter((t) => t.status === 'active').length,
    lines: tenants.reduce((n, t) => n + (t.lineCount || 0), 0),
    agents: tenants.reduce((n, t) => n + (t.agentCount || 0), 0),
  }), [tenants]);

  const togglePause = async () => {
    const paused = setup.config.status !== 'suspended';
    const result = await setPaused(paused);
    if (result.success) toast.success(paused ? 'Calling paused for this company.' : 'Calling resumed.');
    else toast.error(result.error);
  };

  const featureCount = (key) => {
    if (!setup) return null;
    if (key === 'tcn') return setup.accounts?.length || 0;
    if (key === 'users') return tenantUsers?.length || 0;
    if (key === 'team') return setup.agents?.length || 0;
    return null;
  };
  const activeFeature = FEATURES.find((f) => f.key === tab) || FEATURES[0];

  return (
    <div className="ui-page cx-page">
      <PageHeader
        variant="split"
        crumbs={['Communication', 'Calling']}
        title="Softphone settings"
        subtitle="Manage TCN softphone credentials, Caller ID profiles, and agent logins per company."
        icon={PhoneCall}
        context={(
          <dl className="cx-figures">
            <div><dt>Companies</dt><dd>{tenants.length}</dd></div>
            <div><dt>Calling on</dt><dd className="is-ok">{totals.on}</dd></div>
            <div><dt>Caller lines</dt><dd>{totals.lines}</dd></div>
            <div><dt>Agents</dt><dd>{totals.agents}</dd></div>
          </dl>
        )}
      />

      {setupError && (
        <div className="call-notice tone-red">
          <AlertCircle size={16} />
          <span>{setupError}</span>
        </div>
      )}

      {isLoadingTenants ? (
        <section className="ui-card call-empty">
          <Loader2 size={22} className="call-spin" />
          <span>Loading companies…</span>
        </section>
      ) : tenants.length === 0 ? (
        <section className="ui-card call-empty">
          <Building2 size={28} />
          <strong>No companies yet</strong>
        </section>
      ) : (
        <>
          <section className="ui-card cx-strip-card" aria-label="Companies">
            <div className="cx-strip-head">
              <div>
                <b>Companies</b>
                <small>{visible.length} of {tenants.length}</small>
              </div>
              <div className="ui-search cx-search">
                <Search size={15} />
                <input placeholder="Search companies" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search companies" />
              </div>
            </div>
            <div className="cx-strip">
              {visible.map((t) => {
                const on = t.tenantId === selectedTenantId;
                return (
                  <button
                    key={t.tenantId}
                    type="button"
                    className={`cx-company ${on ? 'is-active' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      setTab('tcn');
                      selectTenant(t.tenantId);
                    }}
                  >
                    <span className="cx-company-top">
                      <Avatar name={t.tenantName} accent={on} />
                      <SetupStatusPill status={t.status} />
                    </span>
                    <b>{t.tenantName}</b>
                    <small>
                      {!t.callingEnabled
                        ? 'Not in Module Assignment'
                        : `${t.lineCount} ${t.lineCount === 1 ? 'line' : 'lines'} · ${t.agentCount} connected`}
                    </small>
                  </button>
                );
              })}
              {visible.length === 0 && <div className="call-empty" style={{ padding: 18 }}>No companies match.</div>}
            </div>
          </section>

          {isLoadingSetup || !setup ? (
            <div className="ui-card call-empty">
              <Loader2 size={22} className="call-spin" />
              <span>Loading…</span>
            </div>
          ) : !setup.callingEnabled ? (
            <section className="ui-card cx-off">
              <Avatar name={setup.tenant.tenantName} size="lg" />
              <div>
                <h2>{setup.tenant.tenantName}</h2>
                <p>Calling is not included for this company.</p>
                <div className="call-notice tone-amber" style={{ marginTop: 12 }}>
                  <AlertCircle size={16} />
                  <span>
                    Turn on <b>Communication → Calling</b> and <b>TCN</b> for this company in Module Assignment, then
                    come back here. <Link to="/platform/modules?tab=assignment">Open Module Assignment</Link>
                  </span>
                </div>
              </div>
              <SetupStatusPill status="not_enabled" />
            </section>
          ) : (
            <div className="cx-workspace">
              <div className="ui-card cx-rail" role="tablist" aria-label="Calling setup" aria-orientation="vertical">
                <div className="cx-rail-company">
                  <Avatar name={setup.tenant.tenantName} size="lg" accent />
                  <div>
                    <b>{setup.tenant.tenantName}</b>
                    <SetupStatusPill status={setup.config?.status || 'not_set_up'} />
                  </div>
                </div>
                <p className="cx-rail-meta">
                  {setup.accounts?.length || 0} TCN {setup.accounts?.length === 1 ? 'account' : 'accounts'} ·{' '}
                  {setup.lines.length} caller {setup.lines.length === 1 ? 'profile' : 'profiles'}
                </p>
                {setup.config && ['active', 'ready', 'suspended'].includes(setup.config.status) && (
                  <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm cx-rail-pause" disabled={isSaving} onClick={togglePause}>
                    {setup.config.status === 'suspended' ? <><PlayCircle size={14} /> Resume calling</> : <><PauseCircle size={14} /> Pause calling</>}
                  </button>
                )}
                <div className="cx-rail-items">
                  {FEATURES.map(({ key, icon: Icon, label, hint }) => {
                    const count = featureCount(key);
                    const on = tab === key;
                    return (
                      <button key={key} type="button" role="tab" aria-selected={on} className={`cx-feature ${on ? 'is-active' : ''}`} onClick={() => setTab(key)}>
                        <span className="cx-feature-icon"><Icon size={16} /></span>
                        <span className="cx-feature-text"><b>{label}</b><small>{hint}</small></span>
                        {count !== null && <span className="cx-feature-count">{count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <section className="ui-card cx-body" role="tabpanel" aria-label={activeFeature.label}>
                <header className="cx-body-head">
                  <span className="cx-feature-icon is-accent"><activeFeature.icon size={17} /></span>
                  <div><h2>{activeFeature.label}</h2><p>{activeFeature.hint}</p></div>
                </header>
                {tab === 'tcn' && <TcnAccountsTab />}
                {tab === 'users' && (
                  <TenantUsersTab
                    onConfigureUser={(u) => {
                      setSelectedUser(u);
                      setUserModalOpen(true);
                    }}
                  />
                )}
                {tab === 'dialer' && <DialerTab />}
                {tab === 'team' && <TeamTab />}
                {tab === 'guide' && (
                  <ol className="cx-steps">
                    {STEPS.map((s) => (
                      <li key={s}><span>{s}</span></li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* User Softphone Configuration Modal */}
      <UserSoftphoneModal
        isOpen={userModalOpen}
        onClose={() => {
          setUserModalOpen(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
      />
    </div>
  );
}
