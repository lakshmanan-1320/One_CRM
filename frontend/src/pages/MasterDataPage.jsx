import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Database, Mail, MessageCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import './MasterDataPage.css';

const ENDPOINT = '/crm/master-data/task-categories';
const emptyForm = { name: '', description: '', isActive: true };
const unwrap = (response) => response.data?.data ?? response.data;
const MASTER_DATA_TABS = [
  { id: 'task-categories', label: 'Task Category', requiredFeature: 'workspace_settings_master_data' },
  { id: 'whatsapp-templates', label: 'WhatsApp Template' },
  { id: 'email-templates', label: 'Email Template' },
];
const PAGE_SIZE = 10;

function MasterDataPagination({ page, pageCount, onPageChange }) {
  return <div className="master-data-pagination" aria-label="Master data pages">
    <span>Page {page} of {pageCount} · 10 per page</span>
    <div>
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
      {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
        <button key={number} type="button" className={`ui-btn ui-btn--sm ${page === number ? 'ui-btn--secondary' : 'ui-btn--ghost'}`}
          aria-current={page === number ? 'page' : undefined} onClick={() => onPageChange(number)}>{number}</button>
      ))}
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Next</button>
    </div>
  </div>;
}

export default function MasterDataPage() {
  const { enabledFeatures = [] } = useAuth();
  const hasTaskCategoriesFeature = enabledFeatures.some((feature) =>
    (feature.feature_code || feature.code) === 'workspace_settings_master_data' && feature.enabled !== false
  );
  const visibleTabs = useMemo(() => MASTER_DATA_TABS.filter((tab) =>
    !tab.requiredFeature || (tab.requiredFeature === 'workspace_settings_master_data' && hasTaskCategoriesFeature)
  ), [hasTaskCategoriesFeature]);
  const [activeTab, setActiveTab] = useState(MASTER_DATA_TABS[0].id);
  const tabScrollerRef = useRef(null);
  const [tabScroll, setTabScroll] = useState({ canScrollLeft: false, canScrollRight: false });
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [waTemplates, setWaTemplates] = useState([]);
  const [waLoading, setWaLoading] = useState(false);
  const [waSaving, setWaSaving] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waEditing, setWaEditing] = useState(null);
  const [waForm, setWaForm] = useState({ name: '', language: 'en_US', category: 'UTILITY', body: '' });
  const WA_ENDPOINT = '/tenant/integrations/whatsapp/templates/manage';
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailEditing, setEmailEditing] = useState(null);
  const [emailForm, setEmailForm] = useState({ name: '', subject: '', body: '' });
  const EMAIL_ENDPOINT = '/tenant/integrations/mail/templates';

  const loadCategories = useCallback(async () => {
    try {
      const response = await axiosClient.get(ENDPOINT);
      setCategories(unwrap(response) || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load task categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasTaskCategoriesFeature) loadCategories();
    else setLoading(false);
  }, [hasTaskCategoriesFeature, loadCategories]);

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(visibleTabs[0]?.id || '');
    }
  }, [activeTab, visibleTabs]);

  const loadWaTemplates = useCallback(async () => {
    setWaLoading(true);
    try { const response = await axiosClient.get(WA_ENDPOINT); setWaTemplates(unwrap(response) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to load WhatsApp templates.'); }
    finally { setWaLoading(false); }
  }, []);
  useEffect(() => { if (activeTab === 'whatsapp-templates') loadWaTemplates(); }, [activeTab, loadWaTemplates]);
  const loadEmailTemplates = useCallback(async () => {
    setEmailLoading(true);
    try { setEmailTemplates(unwrap(await axiosClient.get(EMAIL_ENDPOINT)) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to load email templates.'); }
    finally { setEmailLoading(false); }
  }, []);
  useEffect(() => { if (activeTab === 'email-templates') loadEmailTemplates(); }, [activeTab, loadEmailTemplates]);
  useEffect(() => { loadWaTemplates(); loadEmailTemplates(); }, [loadWaTemplates, loadEmailTemplates]);

  const openWaCreate = () => { setWaEditing(null); setWaForm({ name: '', language: 'en_US', category: 'UTILITY', body: '' }); setWaModalOpen(true); };
  const openWaEdit = (template) => { setWaEditing(template); setWaForm({ name: template.name, language: template.language, category: template.category, body: template.components?.find((part) => part.type === 'BODY')?.text || '' }); setWaModalOpen(true); };
  const saveWaTemplate = async (event) => {
    event.preventDefault(); setWaSaving(true);
    try {
      if (waEditing) await axiosClient.patch(`${WA_ENDPOINT}/${encodeURIComponent(waEditing.id)}`, { body: waForm.body });
      else await axiosClient.post(WA_ENDPOINT, waForm);
      await loadWaTemplates(); setWaModalOpen(false);
      toast.success(waEditing ? 'Template updated and resubmitted to Meta for review.' : 'Template submitted to Meta for review.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to save WhatsApp template.'); }
    finally { setWaSaving(false); }
  };
  const deleteWaTemplate = async (template) => {
    if (!window.confirm(`Delete WhatsApp template “${template.name}” from Meta?`)) return;
    try { await axiosClient.delete(`${WA_ENDPOINT}/${encodeURIComponent(template.name)}`); setWaTemplates((items) => items.filter((item) => item.name !== template.name)); toast.success('WhatsApp template deleted.'); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to delete WhatsApp template.'); }
  };
  const openEmailCreate = () => { setEmailEditing(null); setEmailForm({ name: '', subject: '', body: '' }); setEmailModalOpen(true); };
  const openEmailEdit = (template) => { setEmailEditing(template); setEmailForm({ name: template.name, subject: template.subject, body: template.body }); setEmailModalOpen(true); };
  const saveEmailTemplate = async (event) => {
    event.preventDefault(); setEmailSaving(true);
    try {
      if (emailEditing) await axiosClient.put(`${EMAIL_ENDPOINT}/${encodeURIComponent(emailEditing.templateId)}`, emailForm);
      else await axiosClient.post(EMAIL_ENDPOINT, emailForm);
      await loadEmailTemplates(); setEmailModalOpen(false);
      toast.success(emailEditing ? 'Email template updated.' : 'Email template created.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to save email template.'); }
    finally { setEmailSaving(false); }
  };
  const deleteEmailTemplate = async (template) => {
    if (!window.confirm(`Delete email template “${template.name}”?`)) return;
    try { await axiosClient.delete(`${EMAIL_ENDPOINT}/${encodeURIComponent(template.templateId)}`); setEmailTemplates((items) => items.filter((item) => item.templateId !== template.templateId)); toast.success('Email template deleted.'); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to delete email template.'); }
  };

  const updateTabScroll = useCallback(() => {
    const scroller = tabScrollerRef.current;
    if (!scroller) return;
    setTabScroll({
      canScrollLeft: scroller.scrollLeft > 2,
      canScrollRight: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2,
    });
  }, []);

  useEffect(() => {
    updateTabScroll();
    window.addEventListener('resize', updateTabScroll);
    return () => window.removeEventListener('resize', updateTabScroll);
  }, [updateTabScroll]);

  const scrollTabs = (direction) => tabScrollerRef.current?.scrollBy({ left: direction * 220, behavior: 'smooth' });

  const visibleCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories.filter((category) => !query || [category.name, category.description]
      .some((value) => String(value || '').toLowerCase().includes(query)));
  }, [categories, search]);
  const pageCount = Math.max(1, Math.ceil(visibleCategories.length / PAGE_SIZE));
  const activePage = Math.min(currentPage, pageCount);
  const paginatedCategories = visibleCategories.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  useEffect(() => { setCurrentPage(1); }, [search, activeTab]);
  useEffect(() => { setCurrentPage((page) => Math.min(page, pageCount)); }, [pageCount]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (category) => {
    setEditingId(category.id || category.task_category_id);
    setForm({ name: category.name || '', description: category.description || '', isActive: category.is_active !== false });
    setModalOpen(true);
  };

  const updateForm = (event) => {
    const { name, value, checked, type } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const saveCategory = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, description: form.description.trim() || null };
      if (editingId) await axiosClient.patch(`${ENDPOINT}/${editingId}`, payload);
      else await axiosClient.post(ENDPOINT, payload);
      await loadCategories();
      setModalOpen(false);
      toast.success(editingId ? 'Task category updated.' : 'Task category added.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save task category.');
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (category) => {
    if (!window.confirm(`Delete task category “${category.name}”?`)) return;
    try {
      await axiosClient.delete(`${ENDPOINT}/${category.id || category.task_category_id}`);
      setCategories((current) => current.filter((item) => (item.id || item.task_category_id) !== (category.id || category.task_category_id)));
      toast.success('Task category deleted.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to delete task category.');
    }
  };

  const toggleCategoryStatus = async (category) => {
    const id = category.id || category.task_category_id;
    const isActive = !category.is_active;
    try {
      await axiosClient.patch(`${ENDPOINT}/${id}`, {
        name: category.name,
        description: category.description || null,
        isActive,
      });
      setCategories((current) => current.map((item) =>
        (item.id || item.task_category_id) === id ? { ...item, is_active: isActive } : item
      ));
      toast.success(`Task category marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update category status.');
    }
  };

  const tabMeta = {
    'task-categories': { icon: Database, hint: 'Organise tasks', count: categories.length },
    'whatsapp-templates': { icon: MessageCircle, hint: 'Meta approved messages', count: waTemplates.length },
    'email-templates': { icon: Mail, hint: 'Bulk mail content', count: emailTemplates.length },
  };
  const activeCategories = categories.filter((item) => item.is_active).length;
  const waTone = (status) => (status === 'APPROVED' ? 'ok' : status === 'REJECTED' ? 'bad' : 'warn');
  const highlight = (text = '') => String(text).split(/(\{\{[^}]+\}\})/g).map((part, index) => (/^\{\{/.test(part) ? <mark key={index}>{part}</mark> : <React.Fragment key={index}>{part}</React.Fragment>));

  return (
    <main className="ui-page master-data-page">
      <PageHeader crumbs={['Settings', 'Master Data']} title="Master Data" subtitle="Reusable lists and message templates shared across your workspace." icon={Database} />

      <nav ref={tabScrollerRef} onScroll={updateTabScroll} className="md-sources" role="tablist" aria-label="Master data sections">
        {visibleTabs.map((tab) => {
          const meta = tabMeta[tab.id]; const Icon = meta.icon;
          return <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'is-on' : ''} onClick={() => setActiveTab(tab.id)}>
            <span className="md-source-icon"><Icon size={18} /></span>
            <span><b>{tab.label}</b><small>{meta.hint}</small></span>
            <em>{meta.count}</em>
          </button>;
        })}
      </nav>

      {activeTab === 'task-categories' && hasTaskCategoriesFeature && <section className="md-split" role="tabpanel" aria-label="Task Category">
        <div className="ui-card ui-card--flush md-list">
          <header className="md-list-head">
            <label className="ui-search md-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search task categories" aria-label="Search task categories" /></label>
            <button type="button" className="ui-btn ui-btn--primary" onClick={openCreate}><Plus size={15} /> Add Category</button>
          </header>
          {loading ? <p className="md-empty">Loading categories…</p>
            : visibleCategories.length === 0 ? <p className="md-empty">{categories.length ? 'No categories match your search.' : 'No task categories yet. Add one to get started.'}</p>
              : <ul className="md-rows">{paginatedCategories.map((category) => <li key={category.id || category.task_category_id} className={category.is_active ? '' : 'is-off'}>
                <span className="md-row-mark" aria-hidden="true">{(category.name || '?').slice(0, 1)}</span>
                <div className="md-row-text"><b>{category.name}</b><small>{category.description || 'No description'}</small></div>
                <button type="button" className={`md-toggle ${category.is_active ? 'is-on' : ''}`} title={`Click to mark ${category.is_active ? 'inactive' : 'active'}`} aria-label={`Mark ${category.name} ${category.is_active ? 'inactive' : 'active'}`} aria-pressed={Boolean(category.is_active)} onClick={() => toggleCategoryStatus(category)}><i />{category.is_active ? 'Active' : 'Inactive'}</button>
                <div className="md-row-actions">
                  <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit category" aria-label={`Edit ${category.name}`} onClick={() => openEdit(category)}><Pencil size={15} /></button>
                  <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm md-danger" title="Delete category" aria-label={`Delete ${category.name}`} onClick={() => deleteCategory(category)}><Trash2 size={15} /></button>
                </div>
              </li>)}</ul>}
          {!loading && visibleCategories.length > 0 && <MasterDataPagination page={activePage} pageCount={pageCount} onPageChange={setCurrentPage} />}
        </div>
        <aside className="ui-card md-aside">
          <h2>Category health</h2>
          <div className="md-ring" style={{ '--pct': `${categories.length ? (activeCategories / categories.length) * 100 : 0}%` }}><b>{activeCategories}</b><small>of {categories.length} active</small></div>
          <p>Inactive categories stay on existing tasks but are hidden when new tasks are created.</p>
        </aside>
      </section>}

      {activeTab === 'whatsapp-templates' && <section className="md-panel" role="tabpanel" aria-label="WhatsApp Template">
        <header className="md-panel-head"><p>Meta must approve a template before it can be sent. Edits are resubmitted for review.</p><button type="button" className="ui-btn ui-btn--primary" onClick={openWaCreate}><Plus size={15} /> Create Template</button></header>
        {waLoading ? <p className="ui-card md-empty">Loading templates…</p> : waTemplates.length === 0 ? <p className="ui-card md-empty">No WhatsApp templates yet. Create one to submit it to Meta.</p>
          : <div className="md-wa-grid">{waTemplates.map((template) => <article key={template.id || template.name} className="ui-card md-wa">
            <header><div><b>{template.name}</b><small>{template.language} · {String(template.category || '').toLowerCase()}</small></div><StatusChip tone={waTone(template.status)} label={template.status || 'PENDING'} dot /></header>
            <div className="md-bubble">{highlight(template.components?.find((part) => part.type === 'BODY')?.text || '—')}</div>
            <footer>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Edit ${template.name}`} onClick={() => openWaEdit(template)}><Pencil size={14} /> Edit</button>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm md-danger" aria-label={`Delete ${template.name}`} onClick={() => deleteWaTemplate(template)}><Trash2 size={14} /> Delete</button>
            </footer>
          </article>)}</div>}
      </section>}

      {activeTab === 'email-templates' && <section className="md-panel" role="tabpanel" aria-label="Email Template">
        <header className="md-panel-head"><p>Reusable subject and message templates for Bulk Mail campaigns.</p><button type="button" className="ui-btn ui-btn--primary" onClick={openEmailCreate}><Plus size={15} /> Create Template</button></header>
        {emailLoading ? <p className="ui-card md-empty">Loading email templates…</p> : emailTemplates.length === 0 ? <p className="ui-card md-empty">No email templates yet. Create one to use it in Bulk Mail.</p>
          : <div className="md-letters">{emailTemplates.map((template) => <article key={template.templateId} className="ui-card md-letter">
            <span className="md-letter-icon"><Mail size={18} /></span>
            <div className="md-letter-body">
              <small>{template.name}</small>
              <b>{highlight(template.subject)}</b>
              <p>{highlight(template.body)}</p>
            </div>
            <div className="md-letter-side">
              <time>{template.updatedAt ? new Date(template.updatedAt).toLocaleDateString() : '—'}</time>
              <div>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit template" aria-label={`Edit ${template.name}`} onClick={() => openEmailEdit(template)}><Pencil size={15} /></button>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm md-danger" title="Delete template" aria-label={`Delete ${template.name}`} onClick={() => deleteEmailTemplate(template)}><Trash2 size={15} /></button>
              </div>
            </div>
          </article>)}</div>}
      </section>}

      <Modal open={modalOpen} onClose={() => { if (!saving) setModalOpen(false); }} title={editingId ? 'Edit Category' : 'Add Category'} subtitle="Task category"
        footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="md-category-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Category'}</button></>}>
        <form id="md-category-form" className="md-form" onSubmit={saveCategory}>
          <label className="ui-field"><span>Category Name</span><input className="ui-input" name="name" value={form.name} onChange={updateForm} required maxLength="120" autoFocus placeholder="e.g. Follow-up" /></label>
          <label className="ui-field"><span>Description</span><textarea className="ui-input md-textarea" name="description" value={form.description} onChange={updateForm} maxLength="1000" rows="3" placeholder="Optional description" /></label>
          <label className="md-check"><input type="checkbox" name="isActive" checked={form.isActive} onChange={updateForm} /> Active</label>
        </form>
      </Modal>

      <Modal open={waModalOpen} onClose={() => { if (!waSaving) setWaModalOpen(false); }} title={waEditing ? 'Edit Template' : 'Create Template'} subtitle="WhatsApp template"
        footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setWaModalOpen(false)}>Cancel</button><button type="submit" form="md-wa-form" className="ui-btn ui-btn--primary" disabled={waSaving}>{waSaving ? 'Submitting…' : waEditing ? 'Save and Resubmit' : 'Submit for Review'}</button></>}>
        <form id="md-wa-form" className="md-form" onSubmit={saveWaTemplate}>
          {!waEditing && <div className="md-form-row">
            <label className="ui-field"><span>Template Name</span><input className="ui-input" value={waForm.name} onChange={(event) => setWaForm((value) => ({ ...value, name: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))} required maxLength="512" pattern="[a-z0-9_]+" placeholder="order_update" /></label>
            <label className="ui-field"><span>Language</span><input className="ui-input" value={waForm.language} onChange={(event) => setWaForm((value) => ({ ...value, language: event.target.value }))} required maxLength="20" placeholder="en_US" /></label>
            <label className="ui-field"><span>Category</span><select className="ui-select" value={waForm.category} onChange={(event) => setWaForm((value) => ({ ...value, category: event.target.value }))}><option value="UTILITY">Utility</option><option value="MARKETING">Marketing</option></select></label>
          </div>}
          <label className="ui-field"><span>Message Body</span><textarea className="ui-input md-textarea" value={waForm.body} onChange={(event) => setWaForm((value) => ({ ...value, body: event.target.value }))} required maxLength="1024" rows="5" placeholder="Hello {{1}}, your order is ready." /></label>
          {waForm.body && <div className="md-bubble md-bubble--preview">{highlight(waForm.body)}</div>}
          <p className="md-hint">Use numbered placeholders such as {'{{1}}'}. Meta reviews new and edited templates; they appear in the WhatsApp sender after approval.</p>
        </form>
      </Modal>

      <Modal open={emailModalOpen} onClose={() => { if (!emailSaving) setEmailModalOpen(false); }} size="lg" title={emailEditing ? 'Edit Template' : 'Create Template'} subtitle="Email template"
        footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setEmailModalOpen(false)}>Cancel</button><button type="submit" form="md-email-form" className="ui-btn ui-btn--primary" disabled={emailSaving}>{emailSaving ? 'Saving…' : emailEditing ? 'Save Changes' : 'Create Template'}</button></>}>
        <form id="md-email-form" className="md-form" onSubmit={saveEmailTemplate}>
          <label className="ui-field"><span>Template Name</span><input className="ui-input" value={emailForm.name} onChange={(event) => setEmailForm((value) => ({ ...value, name: event.target.value }))} required maxLength="120" placeholder="e.g. New lead introduction" /></label>
          <label className="ui-field"><span>Email Subject</span><input className="ui-input" value={emailForm.subject} onChange={(event) => setEmailForm((value) => ({ ...value, subject: event.target.value }))} required maxLength="250" placeholder="e.g. Hello {{name}}, welcome" /></label>
          <label className="ui-field"><span>Message Body</span><textarea className="ui-input md-textarea" value={emailForm.body} onChange={(event) => setEmailForm((value) => ({ ...value, body: event.target.value }))} required maxLength="100000" rows="7" placeholder="Write your reusable email message…" /></label>
          <p className="md-hint">Personalize with {'{{name}}'} and {'{{email}}'}. These values are filled from each selected lead when the campaign sends.</p>
        </form>
      </Modal>
    </main>
  );
}
