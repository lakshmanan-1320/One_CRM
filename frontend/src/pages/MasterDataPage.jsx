import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Database, Mail, MessageCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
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
    <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
    {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
      <button key={number} type="button" className={page === number ? 'active' : ''}
        aria-current={page === number ? 'page' : undefined} onClick={() => onPageChange(number)}>{number}</button>
    ))}
    <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Next</button>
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

  return (
    <main className="master-data-page">
      <section className="page-head master-data-heading">
        <div><span className="eyebrow">SETTINGS</span><h1>Master Data</h1><p>Manage reusable data and lists for your workspace.</p></div>
      </section>

      <div className="master-data-tabbar">
        <button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs left" disabled={!tabScroll.canScrollLeft} onClick={() => scrollTabs(-1)}><ChevronLeft size={17} /></button>
        <nav ref={tabScrollerRef} className="master-data-tabs" aria-label="Master data sections" onScroll={updateTabScroll}>
          {visibleTabs.map((tab) => (
            <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id}
              className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>
              {tab.id === 'task-categories' ? <Database size={16} /> : <MessageCircle size={16} />}<span>{tab.label}</span>
            </button>
          ))}
        </nav>
        <button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs right" disabled={!tabScroll.canScrollRight} onClick={() => scrollTabs(1)}><ChevronRight size={17} /></button>
      </div>

      {activeTab === 'task-categories' && hasTaskCategoriesFeature && <section className="master-data-section" role="tabpanel" aria-label="Task Category">
        <header className="master-data-section-head">
          <div><h2><Database size={19} /> Task Category</h2><p>Create and manage categories used to organize tasks.</p></div>
          <button type="button" className="primary master-data-add" onClick={openCreate}><Plus size={16} /> Add Category</button>
        </header>
        <div className="master-data-toolbar">
          <label className="master-data-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search task categories" aria-label="Search task categories" /></label>
        </div>
        <div className="card table-card master-data-table-wrap"><table className="master-data-table">
          <thead><tr><th>Category Name</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="4" className="empty">Loading categories…</td></tr>
              : visibleCategories.length === 0 ? <tr><td colSpan="4" className="empty">{categories.length ? 'No categories match your search.' : 'No task categories yet. Add one to get started.'}</td></tr>
                : paginatedCategories.map((category) => <tr key={category.id || category.task_category_id}>
                  <td><strong>{category.name}</strong></td><td>{category.description || '—'}</td>
                  <td><button type="button" className={`master-data-status ${category.is_active ? 'active' : 'inactive'}`} title={`Click to mark ${category.is_active ? 'inactive' : 'active'}`} aria-label={`Mark ${category.name} ${category.is_active ? 'inactive' : 'active'}`} onClick={() => toggleCategoryStatus(category)}>{category.is_active ? 'Active' : 'Inactive'}</button></td>
                  <td><div className="master-data-actions">
                    <button type="button" title="Edit category" aria-label={`Edit ${category.name}`} onClick={() => openEdit(category)}><Pencil size={16} /></button>
                    <button type="button" title="Delete category" aria-label={`Delete ${category.name}`} onClick={() => deleteCategory(category)}><Trash2 size={16} /></button>
                  </div></td>
                </tr>)}
          </tbody>
        </table>
          {!loading && visibleCategories.length > 0 && <MasterDataPagination page={activePage} pageCount={pageCount} onPageChange={setCurrentPage} />}
        </div>
      </section>}

      {activeTab === 'whatsapp-templates' && <section className="master-data-section" role="tabpanel" aria-label="WhatsApp Template">
        <header className="master-data-section-head"><div><h2><MessageCircle size={19} /> WhatsApp Template</h2><p>Create templates for this workspace. Meta must approve a template before it can be sent.</p></div><button type="button" className="primary master-data-add" onClick={openWaCreate}><Plus size={16} /> Create Template</button></header>
        <div className="card table-card master-data-table-wrap"><table className="master-data-table"><thead><tr><th>Name</th><th>Language</th><th>Category</th><th>Status</th><th>Message</th><th>Actions</th></tr></thead><tbody>
          {waLoading ? <tr><td colSpan="6" className="empty">Loading templates…</td></tr> : waTemplates.length === 0 ? <tr><td colSpan="6" className="empty">No WhatsApp templates yet. Create one to submit it to Meta.</td></tr> : waTemplates.map((template) => <tr key={template.id || template.name}><td><strong>{template.name}</strong></td><td>{template.language}</td><td>{template.category}</td><td><span className={`master-data-status ${template.status === 'APPROVED' ? 'active' : 'inactive'}`}>{template.status || 'PENDING'}</span></td><td>{template.components?.find((part) => part.type === 'BODY')?.text || '—'}</td><td><div className="master-data-actions"><button type="button" title="Edit template" aria-label={`Edit ${template.name}`} onClick={() => openWaEdit(template)}><Pencil size={16} /></button><button type="button" title="Delete template" aria-label={`Delete ${template.name}`} onClick={() => deleteWaTemplate(template)}><Trash2 size={16} /></button></div></td></tr>)}
        </tbody></table></div>
      </section>}

      {activeTab === 'email-templates' && <section className="master-data-section" role="tabpanel" aria-label="Email Template">
        <header className="master-data-section-head"><div><h2><Mail size={19} /> Email Template</h2><p>Create reusable subject and message templates for Bulk Mail campaigns.</p></div><button type="button" className="primary master-data-add" onClick={openEmailCreate}><Plus size={16} /> Create Template</button></header>
        <div className="card table-card master-data-table-wrap"><table className="master-data-table"><thead><tr><th>Name</th><th>Subject</th><th>Message</th><th>Updated</th><th>Actions</th></tr></thead><tbody>
          {emailLoading ? <tr><td colSpan="5" className="empty">Loading email templates…</td></tr> : emailTemplates.length === 0 ? <tr><td colSpan="5" className="empty">No email templates yet. Create one to use it in Bulk Mail.</td></tr> : emailTemplates.map((template) => <tr key={template.templateId}><td><strong>{template.name}</strong></td><td>{template.subject}</td><td>{template.body}</td><td>{template.updatedAt ? new Date(template.updatedAt).toLocaleDateString() : '—'}</td><td><div className="master-data-actions"><button type="button" title="Edit template" aria-label={`Edit ${template.name}`} onClick={() => openEmailEdit(template)}><Pencil size={16} /></button><button type="button" title="Delete template" aria-label={`Delete ${template.name}`} onClick={() => deleteEmailTemplate(template)}><Trash2 size={16} /></button></div></td></tr>)}
        </tbody></table></div>
      </section>}

      {modalOpen && <div className="master-data-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
        <section className="master-data-modal" role="dialog" aria-modal="true" aria-labelledby="master-data-modal-title">
          <header><div><span className="eyebrow">TASK CATEGORY</span><h2 id="master-data-modal-title">{editingId ? 'Edit Category' : 'Add Category'}</h2></div><button type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
          <form onSubmit={saveCategory}>
            <label>Category Name<input name="name" value={form.name} onChange={updateForm} required maxLength="120" autoFocus placeholder="e.g. Follow-up" /></label>
            <label>Description<textarea name="description" value={form.description} onChange={updateForm} maxLength="1000" rows="3" placeholder="Optional description" /></label>
            <label className="master-data-active-field"><input type="checkbox" name="isActive" checked={form.isActive} onChange={updateForm} /> Active</label>
            <footer><button type="button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Category'}</button></footer>
          </form>
        </section>
      </div>}

      {waModalOpen && <div className="master-data-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !waSaving) setWaModalOpen(false); }}><section className="master-data-modal" role="dialog" aria-modal="true" aria-labelledby="wa-template-title"><header><div><span className="eyebrow">WHATSAPP TEMPLATE</span><h2 id="wa-template-title">{waEditing ? 'Edit Template' : 'Create Template'}</h2></div><button type="button" aria-label="Close" onClick={() => setWaModalOpen(false)}><X size={19} /></button></header><form onSubmit={saveWaTemplate}>
        {!waEditing && <><label>Template Name<input value={waForm.name} onChange={(event) => setWaForm((value) => ({ ...value, name: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))} required maxLength="512" pattern="[a-z0-9_]+" placeholder="order_update" /></label><label>Language<input value={waForm.language} onChange={(event) => setWaForm((value) => ({ ...value, language: event.target.value }))} required maxLength="20" placeholder="en_US" /></label><label>Category<select value={waForm.category} onChange={(event) => setWaForm((value) => ({ ...value, category: event.target.value }))}><option value="UTILITY">Utility</option><option value="MARKETING">Marketing</option></select></label></>}
        <label>Message Body<textarea value={waForm.body} onChange={(event) => setWaForm((value) => ({ ...value, body: event.target.value }))} required maxLength="1024" rows="5" placeholder="Hello {{1}}, your order is ready." /></label><p className="muted" style={{ margin: 0, fontSize: 12 }}>Use numbered placeholders such as {'{{1}}'}. Meta reviews new and edited templates; they appear in the WhatsApp sender after approval.</p><footer><button type="button" onClick={() => setWaModalOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={waSaving}>{waSaving ? 'Submitting…' : waEditing ? 'Save and Resubmit' : 'Submit for Review'}</button></footer>
      </form></section></div>}

      {emailModalOpen && <div className="master-data-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !emailSaving) setEmailModalOpen(false); }}><section className="master-data-modal" role="dialog" aria-modal="true" aria-labelledby="email-template-title"><header><div><span className="eyebrow">EMAIL TEMPLATE</span><h2 id="email-template-title">{emailEditing ? 'Edit Template' : 'Create Template'}</h2></div><button type="button" aria-label="Close" onClick={() => setEmailModalOpen(false)}><X size={19} /></button></header><form onSubmit={saveEmailTemplate}>
        <label>Template Name<input value={emailForm.name} onChange={(event) => setEmailForm((value) => ({ ...value, name: event.target.value }))} required maxLength="120" placeholder="e.g. New lead introduction" /></label>
        <label>Email Subject<input value={emailForm.subject} onChange={(event) => setEmailForm((value) => ({ ...value, subject: event.target.value }))} required maxLength="250" placeholder="e.g. Hello {{name}}, welcome" /></label>
        <label>Message Body<textarea value={emailForm.body} onChange={(event) => setEmailForm((value) => ({ ...value, body: event.target.value }))} required maxLength="100000" rows="7" placeholder="Write your reusable email message…" /></label>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>Personalize with {'{{name}}'} and {'{{email}}'}. These values are filled from each selected lead when the campaign sends.</p>
        <footer><button type="button" onClick={() => setEmailModalOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={emailSaving}>{emailSaving ? 'Saving…' : emailEditing ? 'Save Changes' : 'Create Template'}</button></footer>
      </form></section></div>}
    </main>
  );
}
