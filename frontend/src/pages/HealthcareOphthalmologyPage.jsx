import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Eye, FileBarChart2, MessageCircle, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, UserRound } from 'lucide-react';
import { toast } from 'react-toastify';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip, toneFor } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import '../styles/healthcare-redesign.css';

const today = new Date().toISOString().slice(0, 10);
const IOP_VALUES = [...Array.from({ length: 61 }, (_, value) => String(value)), 'Not recorded'];
const steppedOptions = (start, end, step, digits = 2) => Array.from(
  { length: Math.round((end - start) / step) + 1 },
  (_, index) => (start + index * step).toFixed(digits)
);
const F = {
  'vision-refraction-tests': { title: 'Vision & Refraction Tests', description: 'Record visual acuity, refraction measurements, and prescription test results.', fields: [
    ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['visualAcuity','Visual acuity','select',['6/60','6/36','6/24','6/18','6/12','6/9','6/6','6/5','Counting fingers','Hand movements','Perception of light','No perception of light']], ['sphere','Sphere (SPH)','number'], ['cylinder','Cylinder (CYL)','number'], ['axis','Axis (degrees)','number'], ['addition','Addition (ADD)','number'], ['notes','Test notes','textarea'],
  ] },
  'eye-examination': { title: 'Eye Examination', description: 'Capture examination findings and clinical observations for each eye.', fields: [
    ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']],
    ['intraocularPressure','Intraocular pressure (mmHg)','select',IOP_VALUES],
    ['anteriorSegment','Anterior segment','select',['Normal','Conjunctiva clear','Cornea clear','Corneal opacity noted','Anterior chamber formed','Anterior chamber shallow','Inflammation noted','Lens clear','Lens opacity noted','Not assessed']],
    ['posteriorSegment','Posterior segment / fundus','select',['Normal fundus appearance','Optic disc finding noted','Retinal finding noted','Macular finding noted','Vitreous finding noted','Fundus not visualized','Not assessed']],
    ['pupil','Pupil findings','select',['Equal and reactive to light','Unequal pupils','Sluggish reaction to light','Non-reactive to light','Not assessed']],
    ['findings','Examination findings','select',['No obvious abnormality noted','Abnormal finding noted','Further evaluation required','Examination incomplete','Not assessed']],
  ] },
  'diagnostics-imaging': { title: 'Diagnostics & Imaging', description: 'Track diagnostic test orders, imaging results, and completion status.', statuses: ['ordered','scheduled','in_progress','completed','cancelled'], fields: [
    ['testType','Test / imaging type','select',['Optical coherence tomography (OCT)','Fundus photography','Visual field test','Corneal topography','Pachymetry','Fluorescein angiography','B-scan ultrasound','A-scan biometry','Specular microscopy','Slit-lamp photography','Other / not listed']], ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['orderedDate','Ordered date','date'], ['resultDate','Result date','date'], ['resultSummary','Result summary','textarea'], ['notes','Notes','textarea'],
  ] },
  'treatment-plan': { title: 'Diagnosis & Treatment Plan', description: 'Document an eye diagnosis, treatment, medication, and follow-up plan.', statuses: ['active','follow_up','completed','cancelled'], fields: [
    ['diagnosis','Diagnosis','select',['Cataract','Glaucoma','Refractive error','Conjunctivitis','Dry eye syndrome','Diabetic retinopathy','Macular degeneration','Retinal disorder','Corneal disorder','Other diagnosis','Not assessed']],
    ['diagnosisCode','ICD-10-CM code group','select',['H25 — Age-related cataract','H40 — Glaucoma','H52 — Disorders of refraction and accommodation','H10 — Conjunctivitis','H04.12 — Dry eye syndrome','H35.3 — Macular degeneration','H33 — Retinal detachment and breaks','H18 — Other disorders of cornea','Not assigned']],
    ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)','Not applicable']],
    ['treatment','Treatment plan','select',['Observation and monitoring','Optical correction','Medication management','Further diagnostic testing','Laser procedure evaluation','Surgery evaluation','Specialist referral','Follow-up examination','No treatment plan recorded']],
    ['medication','Medication / instructions','select',['No medication prescribed','Medication reviewed — no change','Continue current medication as prescribed','Eye drops prescribed — see prescription record','Oral medication prescribed — see prescription record','Medication plan deferred to clinician']],
    ['followUpDate','Follow-up date','date'],
  ] },
  'surgery-planning': { title: 'Surgery Counselling & Estimate Pipeline', description: 'Track each advised procedure from counselling and estimate through the patient decision and surgery booking.', statuses: ['advised','counselling','estimate_prepared','decision_pending','proceeding','booked','completed','declined','not_eligible','cancelled'], openStatuses: ['advised','counselling','estimate_prepared','decision_pending','proceeding','booked'], estimateField: 'estimatedAmount', titleField: 'procedure', fields: [
    ['procedure','Procedure','select',['Cataract surgery (phacoemulsification)','Cataract extraction','YAG laser capsulotomy','Retinal laser procedure','Intravitreal injection','Glaucoma procedure','Pterygium excision','Corneal procedure','Other procedure']], ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['surgeon','Surgeon','doctor'], ['counsellingDate','Counselling date','date'], ['counsellingOutcome','Counselling outcome','select',['Counselling pending','Patient interested','More discussion needed','Patient declined']], ['packageAndLensOptions','Package / lens options discussed','textarea'], ['estimatedAmount','Estimated total (₹)','currency'], ['estimateDate','Estimate prepared date','date'], ['estimateValidUntil','Estimate valid until','date'], ['decisionDeadline','Decision follow-up date','date'], ['patientDecision','Patient decision','select',['Pending','Proceed','Undecided','Declined']], ['surgeryDate','Proposed / booked surgery date','date'], ['anesthesia','Anesthesia / preparation','select',['Topical anesthesia','Local anesthesia','Regional anesthesia','General anesthesia','Sedation with local anesthesia','Not recorded']], ['preoperativeStatus','Pre-operative checklist','select',['Not started','In progress','Ready']], ['followUpDate','Post-surgery review date','date'], ['followUpTime','Post-surgery review time','time'], ['counsellingNotes','Counselling / estimate notes','textarea'],
  ] },
  'optical-prescription': { title: 'Optical Orders & Prescription', description: 'Create prescriptions and track eyewear orders through collection.', statuses: ['active','issued','ordered','in_production','ready','collected','expired','cancelled'], titleField: 'prescriptionType', fields: [
    ['prescriptionType','Prescription type','select',['Distance','Reading','Bifocal','Progressive','Computer use','Contact lens']], ['orderNumber','Optical order number','text'], ['opticalStore','Optical store','text'], ['orderDate','Order date','date'], ['expectedReadyDate','Expected ready date','date'], ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['sphere','Sphere (SPH)','select',steppedOptions(-20,20,0.25)], ['cylinder','Cylinder (CYL)','select',steppedOptions(-10,10,0.25)], ['axis','Axis (degrees)','select',Array.from({length:181},(_,value)=>String(value))], ['addition','Addition (ADD)','select',steppedOptions(0,6,0.25)], ['pupillaryDistance','Pupillary distance (mm)','select',steppedOptions(40,80,0.5,1)], ['lensType','Lens / coating recommendation','select',['Single vision','Bifocal','Progressive','Computer lens','Contact lens','Photochromic','Polycarbonate','Anti-reflective coating','Other lens type']], ['validUntil','Valid until','date'], ['notes','Prescription note','select',['Prescription issued','Collection pending','Lens care instructions reviewed','Follow-up advised','No additional note']],
  ] },
};
const REPORTS = [['hc_ophthalmology_vision_tests','Vision & Refraction Tests'],['hc_ophthalmology_eye_examination','Eye Examination'],['hc_ophthalmology_diagnostics_imaging','Diagnostics & Imaging'],['hc_ophthalmology_treatment_plan','Diagnosis & Treatment Plan'],['hc_ophthalmology_surgery_planning','Surgery & Procedure Planning'],['hc_ophthalmology_optical_prescription','Optical & Prescription']];
const PAGE_SIZE = 10;
const unwrap = (response) => response.data?.data ?? response.data;
const blankForm = () => ({ patientId: '', doctorId: '', recordDate: today, title: '', status: 'active', details: {}, whatsappConsentConfirmed: false });
const pretty = (value) => String(value || '').replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/\b\w/g,(letter) => letter.toUpperCase());

export default function HealthcareOphthalmologyPage() {
  const { feature } = useParams();
  const { navigation } = useAuth();
  const config = F[feature];
  const endpoint = `/industry/healthcare/ophthalmology/${feature}`;
  const [records,setRecords] = useState([]);
  const [options,setOptions] = useState({patients:[],doctors:[]});
  const [report,setReport] = useState(null);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [modal,setModal] = useState(false);
  const [editing,setEditing] = useState(null);
  const [form,setForm] = useState(blankForm);
  const [reviewReminderConfig,setReviewReminderConfig] = useState(null);
  const [reviewTemplates,setReviewTemplates] = useState([]);
  const [reviewReminderOpen,setReviewReminderOpen] = useState(false);
  const [reviewReminderSaving,setReviewReminderSaving] = useState(false);
  const [reviewReminderDraft,setReviewReminderDraft] = useState({templateKey:'',variableMapping:{},reminderHours:'24, 2'});
  const [opticalConfig,setOpticalConfig]=useState(null);
  const [opticalTemplates,setOpticalTemplates]=useState([]);
  const [opticalSettingsOpen,setOpticalSettingsOpen]=useState(false);
  const [opticalSettingsSaving,setOpticalSettingsSaving]=useState(false);
  const [opticalDraft,setOpticalDraft]=useState({templateKey:'',variableMapping:{}});
  const [search,setSearch] = useState('');
  const [statusFilter,setStatusFilter] = useState('all');
  const [activeFilter,setActiveFilter] = useState('all');
  const [doctorFilter,setDoctorFilter] = useState('all');
  const [eyeFilter,setEyeFilter] = useState('all');
  const [dateFrom,setDateFrom] = useState('');
  const [dateTo,setDateTo] = useState('');
  const [page,setPage] = useState(1);
  const [reportFrom,setReportFrom] = useState('');
  const [reportTo,setReportTo] = useState('');
  const [reportFeature,setReportFeature] = useState('all');
  const [reportDoctor,setReportDoctor] = useState('all');
  const [reportStatus,setReportStatus] = useState('all');
  const [reportSearch,setReportSearch] = useState('');
  const [reportSearchApplied,setReportSearchApplied] = useState('');
  const activeLoadRequest=useRef(0);

  const load = useCallback(async () => {
    const requestId=++activeLoadRequest.current;
    setLoading(true);
    try {
      if (feature === 'reports') {
        const response=await axiosClient.get(endpoint,{params:{from:reportFrom||undefined,to:reportTo||undefined,feature:reportFeature,doctorId:reportDoctor==='all'?undefined:reportDoctor,status:reportStatus,search:reportSearchApplied.trim()||undefined}});
        if(requestId===activeLoadRequest.current)setReport(unwrap(response));
      }
      else {
        const [rows,selects] = await Promise.all([axiosClient.get(endpoint),axiosClient.get(`${endpoint}/options`)]);
        if(requestId===activeLoadRequest.current){setRecords(unwrap(rows) || []); setOptions(unwrap(selects) || {patients:[],doctors:[]});}
      }
    } catch (error) { if(requestId===activeLoadRequest.current)toast.error(error.response?.data?.error?.message || 'Could not load Ophthalmology records.'); }
    finally { if(requestId===activeLoadRequest.current)setLoading(false); }
  },[endpoint,feature,reportFrom,reportTo,reportFeature,reportDoctor,reportStatus,reportSearchApplied]);
  useEffect(() => { load(); },[load]);
  useEffect(() => {
    if(feature!=='surgery-planning')return;
    axiosClient.get(`${endpoint}/review-reminder-config`).then((response)=>{
      const saved=unwrap(response);setReviewReminderConfig(saved);
      if(saved)setReviewReminderDraft({templateKey:`${saved.template_name}::${saved.template_language}`,variableMapping:saved.variable_mapping||{},reminderHours:(saved.reminder_hours||[]).join(', ')});
    }).catch((error)=>toast.error(error.response?.data?.error?.message||'Could not load review reminder settings.'));
  },[endpoint,feature]);
  useEffect(()=>{if(feature!=='optical-prescription')return;axiosClient.get(`${endpoint}/ready-alert-config`).then((response)=>{const saved=unwrap(response);setOpticalConfig(saved);if(saved)setOpticalDraft({templateKey:`${saved.template_name}::${saved.template_language}`,variableMapping:saved.variable_mapping||{}});}).catch((error)=>toast.error(error.response?.data?.error?.message||'Could not load optical WhatsApp settings.'));},[endpoint,feature]);
  useEffect(() => { if(feature!=='reports') return undefined; const timer=setTimeout(()=>setReportSearchApplied(reportSearch),350); return ()=>clearTimeout(timer); },[feature,reportSearch]);

  const filtered = useMemo(() => {
    const term=search.trim().toLowerCase();
    return records.filter((row) => {
      const matchesSearch=!term || [row.title,row.patient_name,row.patient_code,row.doctor_name,row.status,...Object.values(row.details || {})].some((value) => String(value ?? '').toLowerCase().includes(term));
      return matchesSearch
        && (statusFilter==='all'||row.status===statusFilter)
        && (activeFilter==='all'||(activeFilter==='active'?row.is_active:!row.is_active))
        && (doctorFilter==='all'||row.doctor_id===doctorFilter)
        && (eyeFilter==='all'||row.details?.eye===eyeFilter)
        && (!dateFrom||String(row.record_date).slice(0,10)>=dateFrom)
        && (!dateTo||String(row.record_date).slice(0,10)<=dateTo);
    });
  },[records,search,statusFilter,activeFilter,doctorFilter,eyeFilter,dateFrom,dateTo]);
  const pageCount=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  const currentPage=Math.min(page,pageCount);
  const visibleRows=filtered.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE);
  const eyeOptions=[...new Set(records.map((row)=>row.details?.eye).filter(Boolean))];
  const resetFilters=()=>{setSearch('');setStatusFilter('all');setActiveFilter('all');setDoctorFilter('all');setEyeFilter('all');setDateFrom('');setDateTo('');setPage(1);};
  const loadReviewTemplates=async()=>{setReviewReminderOpen(true);if(reviewTemplates.length)return;try{setReviewTemplates(unwrap(await axiosClient.get('/tenant/integrations/whatsapp/templates'))||[]);}catch(error){toast.error(error.response?.data?.error?.message||'Connect WhatsApp and load approved templates first.');}};
  const selectedReviewTemplate=reviewTemplates.find((item)=>`${item.name}::${item.language}`===reviewReminderDraft.templateKey);
  const reviewTemplateBody=selectedReviewTemplate?.components?.find((component)=>component.type==='BODY')?.text||'';
  const reviewTemplateVariables=[...new Set([...reviewTemplateBody.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((match)=>match[1]))];
  if(reviewTemplateVariables.every((value)=>/^\d+$/.test(value)))reviewTemplateVariables.sort((a,b)=>Number(a)-Number(b));
  const saveReviewReminder=async(event)=>{event.preventDefault();setReviewReminderSaving(true);try{if(!selectedReviewTemplate)throw new Error('Choose an approved WhatsApp template.');const reminderHours=reviewReminderDraft.reminderHours.split(',').map((value)=>Number(value.trim())).filter(Boolean);const response=await axiosClient.put(`${endpoint}/review-reminder-config`,{templateName:selectedReviewTemplate.name,language:selectedReviewTemplate.language,variableMapping:reviewReminderDraft.variableMapping,reminderHours});setReviewReminderConfig(unwrap(response));toast.success('Post-surgery WhatsApp reminders configured.');setReviewReminderOpen(false);}catch(error){toast.error(error.response?.data?.error?.message||error.message||'Could not save reminder settings.');}finally{setReviewReminderSaving(false);}};
  const openOpticalSettings=async()=>{setOpticalSettingsOpen(true);if(opticalTemplates.length)return;try{setOpticalTemplates(unwrap(await axiosClient.get('/tenant/integrations/whatsapp/templates'))||[]);}catch(error){toast.error(error.response?.data?.error?.message||'Connect WhatsApp and load approved templates first.');}};
  const selectedOpticalTemplate=opticalTemplates.find((item)=>`${item.name}::${item.language}`===opticalDraft.templateKey);
  const opticalBody=selectedOpticalTemplate?.components?.find((component)=>component.type==='BODY')?.text||'';
  const opticalTokens=[...new Set([...opticalBody.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((match)=>match[1]))];if(opticalTokens.every((value)=>/^\d+$/.test(value)))opticalTokens.sort((a,b)=>Number(a)-Number(b));
  const saveOpticalSettings=async(event)=>{event.preventDefault();setOpticalSettingsSaving(true);try{if(!selectedOpticalTemplate)throw new Error('Choose an approved WhatsApp template.');const response=await axiosClient.put(`${endpoint}/ready-alert-config`,{templateName:selectedOpticalTemplate.name,language:selectedOpticalTemplate.language,variableMapping:opticalDraft.variableMapping});setOpticalConfig(unwrap(response));toast.success('Spectacles-ready WhatsApp alert configured.');setOpticalSettingsOpen(false);await load();}catch(error){toast.error(error.response?.data?.error?.message||error.message||'Could not save optical alert settings.');}finally{setOpticalSettingsSaving(false);}};
  const openNew = () => { setEditing(null);setForm({...blankForm(),status:config?.statuses?.[0]||'active'});setModal(true); };
  const openEdit = (row) => { setEditing(row.record_id);setForm({patientId:row.patient_id,doctorId:row.doctor_id || '',recordDate:String(row.record_date).slice(0,10),title:row.title,status:row.status,details:row.details || {},whatsappConsentConfirmed:row.whatsapp_consent_confirmed===true});setModal(true); };
  const setDetail = (key,value) => setForm((old) => ({...old,title:config?.titleField===key?value:old.title,details:{...old.details,[key]:value}}));
  const save = async (event) => {
    event.preventDefault();setSaving(true);
    try { const body={...form,doctorId:form.doctorId || null}; if(editing) await axiosClient.put(`${endpoint}/${editing}`,body);else await axiosClient.post(endpoint,body); toast.success(editing?'Record updated.':'Record saved.');setModal(false);await load(); }
    catch(error){toast.error(error.response?.data?.error?.message || 'Could not save the record.');} finally{setSaving(false);}
  };
  const toggleActive = async (row) => { const isActive=!row.is_active;try{await axiosClient.patch(`${endpoint}/${row.record_id}/active`,{isActive});toast.success(isActive?'Record activated.':'Record deactivated.');await load();}catch(error){toast.error(error.response?.data?.error?.message || 'Could not update record status.');} };

  // Menu entries such as /ophthalmology/overview land on the first clinical section.
  if (!config && feature !== 'reports') return <Navigate to={`/module/healthcare/ophthalmology/${Object.keys(F)[0]}`} replace />;
  const title=feature==='reports'?'Ophthalmology Reports':config.title;
  const description=feature==='reports'?'Review activity and open work across Ophthalmology modules.':config.description;
  const stageList=config?.statuses||['active','completed','cancelled'];
  const stageCounts=stageList.map((status)=>({status,count:records.filter((row)=>row.status===status).length,value:config?.estimateField?records.filter((row)=>row.status===status).reduce((sum,row)=>sum+Number(row.details?.[config.estimateField]||0),0):0}));
  const openStatuses=config?.openStatuses||['ordered','scheduled','planned','in_progress','follow_up'];
  // Only offer services this workspace's navigation grants (the router redirects the rest).
  const navPaths=new Set();(function collect(items=[]){items.forEach((item)=>{if(item?.path)navPaths.add(item.path.split('?')[0]);collect(item?.subItems||[]);});})(navigation||[]);
  const serviceLinks=[...Object.entries(F).map(([key,item])=>[key,item.title]),['reports','Reports']].filter(([key])=>key===feature||navPaths.has(`/module/healthcare/ophthalmology/${key}`));
  const modalTitle=feature==='surgery-planning'?(editing?'Edit surgery enquiry':'Add surgery enquiry'):(editing?'Edit record':'New record');
  return <main className="ui-page hc-page ho-page">
    <PageHeader crumbs={['Healthcare','Ophthalmology',title]} title={title} subtitle={description} icon={Eye}
      actions={feature!=='reports'?<>{feature==='surgery-planning'&&<button className="ui-btn ui-btn--secondary" type="button" onClick={loadReviewTemplates}><MessageCircle size={15}/> WhatsApp reminder settings</button>}{feature==='optical-prescription'&&<button className="ui-btn ui-btn--secondary" type="button" onClick={openOpticalSettings}><MessageCircle size={15}/> WhatsApp ready alert settings</button>}<button className="ui-btn ui-btn--primary" type="button" onClick={openNew}><Plus size={15}/> New record</button></>:null} />
    <nav className="ho-nav" aria-label="Ophthalmology services">{serviceLinks.map(([key,label])=><NavLink key={key} to={`/module/healthcare/ophthalmology/${key}`} className={({isActive})=>`ho-nav-link ${isActive?'is-on':''}`}>{key==='reports'?<FileBarChart2 size={14}/>:<Eye size={14}/>}{label}</NavLink>)}</nav>

    {feature==='surgery-planning'&&reviewReminderOpen&&<section className="ui-card hc-wa ho-wa"><div className="hc-card-head"><div><h2>Post-surgery WhatsApp reminders</h2><p>Choose this client’s approved template, map its variables, and set reminder offsets in hours before the review.</p></div><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setReviewReminderOpen(false)}>Close</button></div><form className="hc-form ho-wa-form" onSubmit={saveReviewReminder}>
      <label>Approved WhatsApp template<select required value={reviewReminderDraft.templateKey} onChange={(event)=>setReviewReminderDraft((old)=>({...old,templateKey:event.target.value,variableMapping:{}}))}><option value="">Select template</option>{reviewTemplates.map((item)=><option key={`${item.name}::${item.language}`} value={`${item.name}::${item.language}`}>{item.name} · {item.language}</option>)}</select></label>
      <label>Reminder offsets (hours before review)<input required value={reviewReminderDraft.reminderHours} onChange={(event)=>setReviewReminderDraft((old)=>({...old,reminderHours:event.target.value}))} placeholder="24, 2"/><small>Example: 48, 24, 2 (maximum five values)</small></label>
      {reviewTemplateVariables.map((token)=><label key={token}>Template variable {`{{${token}}}`} maps to<select required value={reviewReminderDraft.variableMapping[String(token)]||''} onChange={(event)=>setReviewReminderDraft((old)=>({...old,variableMapping:{...old.variableMapping,[String(token)]:event.target.value}}))}><option value="">Select patient/surgery field</option>{[['patient_name','Patient name'],['procedure','Procedure'],['surgery_date','Surgery date'],['review_date','Review date'],['review_time','Review time'],['doctor_name','Surgeon']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}
      {!reviewTemplateVariables.length&&selectedReviewTemplate&&<p className="hc-wide hc-hint">This template has no body variables. Choose a template with numbered or named body variables for patient-specific details.</p>}
      <div className="hc-wide hc-wa-save"><button type="submit" className="ui-btn ui-btn--primary" disabled={reviewReminderSaving||!reviewTemplateVariables.length}>{reviewReminderSaving?'Saving…':'Save reminder setup'}</button>{reviewReminderConfig?.template_name&&<span>Configured: {reviewReminderConfig.template_name} ({reviewReminderConfig.template_language})</span>}</div>
    </form></section>}
    {feature==='optical-prescription'&&opticalSettingsOpen&&<section className="ui-card hc-wa ho-wa"><div className="hc-card-head"><div><h2>Spectacles-ready WhatsApp alert</h2><p>Choose this client’s approved template and map its variables. The alert sends when an opted-in order is marked Ready.</p></div><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setOpticalSettingsOpen(false)}>Close</button></div><form className="hc-form ho-wa-form" onSubmit={saveOpticalSettings}>
      <label>Approved WhatsApp template<select required value={opticalDraft.templateKey} onChange={(event)=>setOpticalDraft({templateKey:event.target.value,variableMapping:{}})}><option value="">Select template</option>{opticalTemplates.map((item)=><option key={`${item.name}::${item.language}`} value={`${item.name}::${item.language}`}>{item.name} · {item.language}</option>)}</select></label>
      {opticalTokens.map((token)=><label key={token}>Template variable {`{{${token}}}`} maps to<select required value={opticalDraft.variableMapping[String(token)]||''} onChange={(event)=>setOpticalDraft((old)=>({...old,variableMapping:{...old.variableMapping,[String(token)]:event.target.value}}))}><option value="">Select optical order field</option>{[['patient_name','Patient name'],['order_number','Order number'],['lens_type','Lens type'],['order_date','Order date'],['expected_ready_date','Expected ready date'],['optical_store','Optical store']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}
      {selectedOpticalTemplate&&!opticalTokens.length&&<p className="hc-wide hc-hint">Choose a template with numbered or named body variables.</p>}
      <div className="hc-wide hc-wa-save"><button type="submit" className="ui-btn ui-btn--primary" disabled={opticalSettingsSaving||!opticalTokens.length}>{opticalSettingsSaving?'Saving…':'Save ready alert setup'}</button>{opticalConfig?.template_name&&<span>Configured: {opticalConfig.template_name} ({opticalConfig.template_language})</span>}</div>
    </form></section>}

    {feature==='reports'?<ReportView report={report} loading={loading} filters={{from:reportFrom,to:reportTo,feature:reportFeature,doctor:reportDoctor,status:reportStatus,search:reportSearch}} onChange={(key,value)=>({from:setReportFrom,to:setReportTo,feature:setReportFeature,doctor:setReportDoctor,status:setReportStatus,search:setReportSearch}[key]?.(value))} onReset={()=>{setReportFrom('');setReportTo('');setReportFeature('all');setReportDoctor('all');setReportStatus('all');setReportSearch('');setReportSearchApplied('');setPage(1);}} onRefresh={load}/>:<>
      <dl className="ho-stats">
        <div><dt>{feature==='surgery-planning'?'Surgery enquiries':'Total records'}</dt><dd>{records.length}</dd></div>
        <div><dt>Active</dt><dd>{records.filter((r)=>r.is_active).length}</dd></div>
        <div><dt>{feature==='surgery-planning'?'Open pipeline':'Open items'}</dt><dd>{records.filter((r)=>r.is_active&&openStatuses.includes(r.status)).length}</dd></div>
        <div><dt>Patients</dt><dd>{new Set(records.map((r)=>r.patient_id)).size}</dd></div>
        {config.estimateField&&<div className="is-accent"><dt>Open estimate value</dt><dd>₹{records.filter((row)=>row.is_active&&config.openStatuses.includes(row.status)).reduce((sum,row)=>sum+Number(row.details?.[config.estimateField]||0),0).toLocaleString('en-IN')}</dd></div>}
      </dl>
      <section className={`ho-stages ${config.estimateField?'is-pipeline':''}`} aria-label="Filter by workflow status">
        {stageCounts.map((stage,index)=><button type="button" key={stage.status} aria-pressed={statusFilter===stage.status} className={`ho-stage ${statusFilter===stage.status?'is-on':''}`} onClick={()=>{setStatusFilter(statusFilter===stage.status?'all':stage.status);setPage(1);}}>
          {config.estimateField&&<i>{index+1}</i>}<span>{pretty(stage.status)}</span><b>{stage.count}</b>{config.estimateField&&stage.value>0&&<small>₹{stage.value.toLocaleString('en-IN')}</small>}
        </button>)}
      </section>
      <section className="ui-card hc-filters ho-filters" aria-label="Search and filter records">
        <label className="ui-search hc-search"><Search size={15}/><input placeholder="Search patient, doctor, title, or status" value={search} onChange={(e)=>{setSearch(e.target.value);setPage(1);}}/></label>
        <select className="ui-select" aria-label="Filter workflow status" value={statusFilter} onChange={(e)=>{setStatusFilter(e.target.value);setPage(1);}}><option value="all">All workflow statuses</option>{stageList.map((s)=><option key={s} value={s}>{pretty(s)}</option>)}</select>
        <select className="ui-select" aria-label="Filter active status" value={activeFilter} onChange={(e)=>{setActiveFilter(e.target.value);setPage(1);}}><option value="all">Active and inactive</option><option value="active">Active only</option><option value="inactive">Inactive only</option></select>
        <select className="ui-select" aria-label="Filter doctor" value={doctorFilter} onChange={(e)=>{setDoctorFilter(e.target.value);setPage(1);}}><option value="all">All doctors</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}</select>
        <select className="ui-select" aria-label="Filter eye" value={eyeFilter} onChange={(e)=>{setEyeFilter(e.target.value);setPage(1);}}><option value="all">Both / all eyes</option>{eyeOptions.map((eye)=><option key={eye} value={eye}>{eye}</option>)}</select>
        <label className="hc-date">From<input className="ui-input" aria-label="Date from" type="date" value={dateFrom} onChange={(e)=>{setDateFrom(e.target.value);setPage(1);}}/></label>
        <label className="hc-date">To<input className="ui-input" aria-label="Date to" type="date" value={dateTo} onChange={(e)=>{setDateTo(e.target.value);setPage(1);}}/></label>
        <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button>
      </section>
      <section className="ui-card ui-card--flush ho-records">
        <div className="hc-list-head"><b>{filtered.length} record{filtered.length===1?'':'s'}</b><small>Newest first as recorded</small></div>
        {loading?<p className="hc-empty">Loading records…</p>:!filtered.length?<p className="hc-empty">No records match these filters.</p>:<ul>{visibleRows.map((row)=>{const eye=eyeCode(row.details?.eye);return <li key={row.record_id} className={row.is_active?'':'is-inactive'}>
          <span className={`ho-eye ${eye?`is-${eye.toLowerCase()}`:''}`} title={row.details?.eye||'Eye not recorded'}>{eye||<Eye size={15}/>}</span>
          <div className="ho-rec-main">
            <div className="ho-rec-top"><b>{row.title}</b><code>{row.patient_code||row.record_id.slice(0,8)}</code></div>
            <div className="ho-rec-meta"><span><UserRound size={13}/>{row.patient_name}</span><span>{row.doctor_name||'Unassigned'}</span><span><CalendarDays size={13}/>{String(row.record_date).slice(0,10)}</span></div>
            <DetailsSummary details={row.details}/>
            {feature==='optical-prescription'&&row.optical_ready_alert&&<small className="ho-rec-wa" title={row.optical_ready_alert.lastError||'WhatsApp alert status'}><MessageCircle size={12}/> WhatsApp: {pretty(row.optical_ready_alert.status)}</small>}
          </div>
          <div className="ho-rec-side"><StatusChip tone={hoTone(row.status)} label={pretty(row.status)}/>{!row.is_active&&<StatusChip tone="muted" label="Inactive" dot={false}/>}</div>
          <div className="hc-actions"><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`Edit ${row.title}`} title="Edit" onClick={()=>openEdit(row)}><Pencil size={15}/></button><button type="button" className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm hc-toggle ${row.is_active?'is-active':''}`} aria-label={`${row.is_active?'Deactivate':'Activate'} ${row.title}`} title={row.is_active?'Deactivate':'Activate'} onClick={()=>toggleActive(row)}>{row.is_active?<ToggleRight size={18}/>:<ToggleLeft size={18}/>}</button></div>
        </li>;})}</ul>}
        <footer className="hc-pager"><span>Showing {filtered.length?(currentPage-1)*PAGE_SIZE+1:0}–{Math.min(currentPage*PAGE_SIZE,filtered.length)} of {filtered.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>setPage((p)=>p-1)}><ChevronLeft size={16}/></button><span>Page {currentPage} of {pageCount}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Next page" disabled={currentPage>=pageCount} onClick={()=>setPage((p)=>p+1)}><ChevronRight size={16}/></button></div></footer>
      </section>
    </>}
    {config&&<Modal open={modal} size="lg" onClose={()=>setModal(false)} title={modalTitle} subtitle={`Ophthalmology workflow · ${config.title}`} footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={()=>setModal(false)}>Cancel</button><button type="submit" form="ho-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving?'Saving…':editing?'Save changes':feature==='surgery-planning'?'Save surgery enquiry':'Save record'}</button></>}>
      <form id="ho-form" className="hc-form" onSubmit={save}>
        <label>Patient<select required value={form.patientId} onChange={(e)=>setForm((old)=>({...old,patientId:e.target.value}))}><option value="">Select patient</option>{options.patients.map((p)=><option key={p.patient_id} value={p.patient_id}>{p.patient_name} · {p.patient_code}</option>)}</select></label>
        <label>Doctor<select value={form.doctorId} onChange={(e)=>setForm((old)=>({...old,doctorId:e.target.value}))}><option value="">Not assigned</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}{d.specialty?` · ${d.specialty}`:''}</option>)}</select></label>
        {!config.titleField&&<label className="hc-wide">Record title<input required maxLength="240" value={form.title} onChange={(e)=>setForm((old)=>({...old,title:e.target.value}))} placeholder={`e.g. ${config.title}`}/></label>}
        <label>{feature==='surgery-planning'?'Pipeline opened':'Record date'}<input required type="date" value={form.recordDate} onChange={(e)=>setForm((old)=>({...old,recordDate:e.target.value}))}/></label>
        <label>{feature==='surgery-planning'?'Pipeline stage':'Status'}<select required value={form.status} onChange={(e)=>setForm((old)=>({...old,status:e.target.value}))}>{stageList.map((s)=><option key={s} value={s}>{pretty(s)}</option>)}</select></label>
        <strong>Clinical details</strong>
        {config.fields.map(([key,label,type,choices])=><label className={type==='textarea'?'hc-wide':''} key={key}>{label}{type==='textarea'?<textarea rows="3" value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}/>:type==='select'?<select required={config.titleField===key} value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}><option value="">Select</option>{choices.map((v)=><option key={v} value={v}>{v}</option>)}</select>:type==='doctor'?<select value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}><option value="">Select surgeon</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}</select>:<input type={type==='currency'?'number':type} min={type==='currency'?'0':undefined} step={type==='currency'?'0.01':type==='number'?'0.25':undefined} value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}/>}</label>)}
        {feature==='surgery-planning'&&<label className="hc-wide hc-check"><input type="checkbox" checked={form.whatsappConsentConfirmed} onChange={(e)=>setForm((old)=>({...old,whatsappConsentConfirmed:e.target.checked}))}/> Patient agreed to receive post-surgery review reminders on WhatsApp</label>}
        {feature==='optical-prescription'&&<label className="hc-wide hc-check"><input type="checkbox" checked={form.whatsappConsentConfirmed} onChange={(e)=>setForm((old)=>({...old,whatsappConsentConfirmed:e.target.checked}))}/> Patient agreed to receive optical order WhatsApp alerts</label>}
      </form>
    </Modal>}
  </main>;
}

const HO_TONES={ordered:'info',scheduled:'warn',in_progress:'warn',planned:'info',follow_up:'warn',advised:'info',counselling:'warn',estimate_prepared:'warn',decision_pending:'warn',proceeding:'info',booked:'info',issued:'ok',in_production:'warn',ready:'ok',collected:'ok',not_eligible:'bad',declined:'bad'};
function hoTone(status){return HO_TONES[status]||toneFor(status);}
function eyeCode(eye){const text=String(eye||'');if(/\(OD\)/.test(text))return 'OD';if(/\(OS\)/.test(text))return 'OS';if(/both/i.test(text))return 'OU';return '';}
function DetailsSummary({details={}}){const entries=Object.entries(details).filter(([k,v])=>k!=='eye'&&v!==''&&v!==null&&v!==undefined);entries.sort(([a],[b])=>a==='estimatedAmount'?-1:b==='estimatedAmount'?1:0);const items=entries.slice(0,4);return items.length?<dl className="ho-details">{items.map(([k,v])=><div key={k}><dt>{pretty(k)}</dt><dd>{k==='estimatedAmount'?`₹${Number(v||0).toLocaleString('en-IN')}`:String(v)}</dd></div>)}</dl>:<span className="ho-details is-empty">No clinical details recorded</span>;}
function ReportView({report,loading,filters,onChange,onReset,onRefresh}){
  const moduleMap=new Map(REPORTS.map(([code,label])=>[code,label]));
  const term=filters.search.trim().toLowerCase();
  const rows=(report?.rows||[]).filter((row)=>{
    const recordDate=String(row.record_date).slice(0,10);
    return (!filters.from||recordDate>=filters.from)&&(!filters.to||recordDate<=filters.to)
      &&(filters.feature==='all'||row.feature_code===filters.feature)
      &&(filters.doctor==='all'||row.doctor_id===filters.doctor)
      &&(filters.status==='all'||row.status===filters.status)
      &&(!term||[row.title,row.patient_name,row.patient_code,row.doctor_name,JSON.stringify(row.details||{})].some((value)=>String(value??'').toLowerCase().includes(term)));
  });
  const summary={total_records:report?.truncated?report.summary?.total_records:rows.length,patients_seen:new Set(rows.map((row)=>row.patient_id)).size,records_today:rows.filter((row)=>String(row.record_date).slice(0,10)===today).length,open_items:rows.filter((row)=>['ordered','scheduled','planned','in_progress','follow_up'].includes(row.status)).length,completed_records:rows.filter((row)=>row.status==='completed').length};
  const moduleBuckets=new Map();
  rows.forEach((row)=>{const item=moduleBuckets.get(row.feature_code)||{feature_code:row.feature_code,total_records:0,open_items:0,completed_records:0,latest_record_date:row.record_date};item.total_records+=1;if(['ordered','scheduled','planned','in_progress','follow_up'].includes(row.status))item.open_items+=1;if(row.status==='completed')item.completed_records+=1;if(String(row.record_date)>String(item.latest_record_date))item.latest_record_date=row.record_date;moduleBuckets.set(row.feature_code,item);});
  const modules=[...moduleBuckets.values()].sort((a,b)=>b.total_records-a.total_records);
  const statusBuckets=new Map();rows.forEach((row)=>statusBuckets.set(row.status,(statusBuckets.get(row.status)||0)+1));
  const statuses=[...statusBuckets.entries()].map(([status,total_records])=>({status,total_records})).sort((a,b)=>b.total_records-a.total_records);
  const trendBuckets=new Map();rows.forEach((row)=>{const key=String(row.record_date).slice(0,10);const item=trendBuckets.get(key)||{record_date:key,total_records:0,completed_records:0};item.total_records+=1;if(row.status==='completed')item.completed_records+=1;trendBuckets.set(key,item);});
  const trend=[...trendBuckets.values()].sort((a,b)=>String(a.record_date).localeCompare(String(b.record_date)));
  const doctors=report?.doctors||[];
  const [page,setPage]=useState(1);
  const [pdfLoading,setPdfLoading]=useState(false);
  const pageSize=12;
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));
  const currentPage=Math.min(page,pages);
  const pageRows=rows.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const maxModule=Math.max(...modules.map((item)=>Number(item.total_records||0)),1);
  const maxTrend=Math.max(...trend.map((item)=>Number(item.total_records||0)),1);
  const statusTotal=Math.max(1,statuses.reduce((sum,item)=>sum+item.total_records,0));
  const exportCsv=()=>{
    if(!rows.length)return;
    if(report?.truncated){toast.info('Narrow the report filters below 5,000 records before exporting.');return;}
    const columns=['Record date','Module','Patient','Patient ID','Doctor','Title','Status','Clinical details'];
    const values=(row)=>[String(row.record_date).slice(0,10),moduleMap.get(row.feature_code)||row.feature_code,row.patient_name,row.patient_code,row.doctor_name||'',row.title,row.status,JSON.stringify(row.details||{})];
    const quote=(value)=>`"${String(value??'').replaceAll('"','""')}"`;
    const csv=[columns.map(quote).join(','),...rows.map((row)=>values(row).map(quote).join(','))].join('\n');
    const url=URL.createObjectURL(new Blob(['﻿',csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='ophthalmology-report.csv';link.click();URL.revokeObjectURL(url);
  };
  const exportPdf=async()=>{
    if(!rows.length)return;
    if(report?.truncated){toast.info('Narrow the report filters below 5,000 records before exporting.');return;}
    setPdfLoading(true);
    try{
      const {default:html2pdf}=await import('html2pdf.js');
      const escape=(value)=>String(value??'—').replace(/[&<>"']/g,(char)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
      const tableRows=rows.map((row)=>`<tr><td>${escape(String(row.record_date).slice(0,10))}</td><td>${escape(moduleMap.get(row.feature_code)||row.feature_code)}</td><td>${escape(row.patient_name)} (${escape(row.patient_code)})</td><td>${escape(row.doctor_name||'Unassigned')}</td><td>${escape(row.title)}</td><td>${escape(pretty(row.status))}</td><td>${escape(JSON.stringify(row.details||{}))}</td></tr>`).join('');
      const container=document.createElement('div');
      container.innerHTML=`<header style="font-family:Arial;color:#173b62;border-bottom:2px solid #2b78b8;padding-bottom:14px;margin-bottom:16px"><div style="font-size:10px;letter-spacing:1px;color:#61758c">HEALTHCARE · OPHTHALMOLOGY</div><h1 style="font-size:23px;margin:6px 0">Ophthalmology Clinical Activity Report</h1><div style="font-size:10px;color:#64748b">${escape(filters.from||'All dates')} to ${escape(filters.to||'Present')} / ${rows.length} records / Generated ${escape(new Date().toLocaleString())}</div></header><div style="display:flex;gap:18px;margin:0 0 15px;font:11px Arial;color:#354a60"><b>Total records: ${escape(summary.total_records||0)}</b><b>Patients: ${escape(summary.patients_seen||0)}</b><b>Open items: ${escape(summary.open_items||0)}</b><b>Completed: ${escape(summary.completed_records||0)}</b></div><table style="width:100%;border-collapse:collapse;font:8px Arial;color:#243247"><thead><tr>${['Date','Module','Patient','Doctor','Record','Status','Details'].map((label)=>`<th style="background:#edf4fb;text-align:left;padding:6px;border:1px solid #d7e0e9">${label}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>`;
      const style=document.createElement('style');style.textContent='td{padding:5px;border:1px solid #d7e0e9;vertical-align:top;overflow-wrap:anywhere}tr{page-break-inside:avoid}';container.prepend(style);
      await html2pdf().set({margin:10,filename:'ophthalmology-clinical-activity-report.pdf',image:{type:'jpeg',quality:.95},html2canvas:{scale:2,backgroundColor:'#ffffff'},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'},pagebreak:{mode:['css','legacy'],avoid:['tr']}}).from(container).save();
      toast.success('Ophthalmology PDF report downloaded.');
    }catch(error){toast.error(error.message||'Could not create the PDF report.');}
    finally{setPdfLoading(false);}
  };
  const update=(key,value)=>{setPage(1);onChange(key,value);};
  return <>
    <section className="ui-card ho-rep-bar" aria-label="Report filters">
      <div className="ho-rep-bar-head"><div><h2>Clinical reports & analytics</h2><p>Review activity across ophthalmology services, find clinical records, and export the filtered report.</p></div><div className="hc-actions"><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={exportCsv} disabled={!rows.length||report?.truncated}><Download size={14}/> CSV</button><button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={exportPdf} disabled={!rows.length||report?.truncated||pdfLoading}><Download size={14}/>{pdfLoading?'Preparing PDF...':'Download PDF'}</button></div></div>
      <div className="ho-rep-filters">
        <label className="hc-date">From<input className="ui-input" type="date" max={filters.to||undefined} value={filters.from} onChange={(event)=>update('from',event.target.value)}/></label>
        <label className="hc-date">To<input className="ui-input" type="date" min={filters.from||undefined} value={filters.to} onChange={(event)=>update('to',event.target.value)}/></label>
        <select className="ui-select" aria-label="Ophthalmology module" value={filters.feature} onChange={(event)=>update('feature',event.target.value)}><option value="all">All modules</option>{REPORTS.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select>
        <select className="ui-select" aria-label="Doctor" value={filters.doctor} onChange={(event)=>update('doctor',event.target.value)}><option value="all">All doctors</option>{doctors.map((doctor)=><option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name}</option>)}</select>
        <select className="ui-select" aria-label="Status" value={filters.status} onChange={(event)=>update('status',event.target.value)}><option value="all">All statuses</option>{['active','ordered','scheduled','planned','in_progress','follow_up','completed','issued','expired','cancelled'].map((status)=><option key={status} value={status}>{pretty(status)}</option>)}</select>
        <label className="ui-search hc-search"><Search size={15}/><input type="search" aria-label="Search report" value={filters.search} onChange={(event)=>update('search',event.target.value)} placeholder="Search patient, record, or clinical detail"/></label>
        <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={onReset}><RotateCcw size={14}/> Reset</button>
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={onRefresh} disabled={loading}><FileBarChart2 size={14}/>{loading?'Updating…':'Update report'}</button>
      </div>
    </section>
    <dl className="ho-rep-kpis">
      {[['Clinical records',summary.total_records,'Matching filters'],['Patients represented',summary.patients_seen,'Unique patient records'],['Open care items',summary.open_items,'Ordered, planned or follow-up'],['Completed records',summary.completed_records,'Marked completed'],['Records today',summary.records_today,'Current date']].map(([label,value,hint])=><div key={label}><dt>{label}</dt><dd>{loading?'—':value||0}</dd><small>{hint}</small></div>)}
    </dl>
    <div className="ho-rep-grid">
      <section className="ui-card"><div className="hc-card-head"><div><h2>Activity by service</h2><p>Record volume and open care items by module</p></div></div>{loading?<p className="hc-empty">Loading service activity...</p>:!modules.length?<p className="hc-empty">No records match these filters.</p>:<div className="dr-bars">{modules.map((item)=><div className="dr-bar" key={item.feature_code}><div className="dr-bar-label"><b>{moduleMap.get(item.feature_code)||item.feature_code}</b><span>{item.total_records} records · {item.open_items} open · {item.completed_records} completed</span></div><div className="dr-bar-track"><i style={{width:`${Math.max(3,Number(item.total_records||0)/maxModule*100)}%`}}/></div><b className="dr-bar-value">{item.total_records}</b></div>)}</div>}</section>
      <section className="ui-card"><div className="hc-card-head"><div><h2>Status distribution</h2><p>Workflow state for matching records</p></div></div>{loading?<p className="hc-empty">Loading status summary...</p>:!statuses.length?<p className="hc-empty">No status data available.</p>:<><div className="ho-status-bar" aria-hidden="true">{statuses.map((item)=><i key={item.status} className={`is-${hoTone(item.status)}`} style={{flexGrow:item.total_records}}/>)}</div><ul className="ho-status-list">{statuses.map((item)=><li key={item.status}><StatusChip tone={hoTone(item.status)} label={pretty(item.status)}/><b>{item.total_records}</b><small>{Math.round(item.total_records/statusTotal*100)}%</small></li>)}</ul></>}</section>
    </div>
    <section className="ui-card"><div className="hc-card-head"><div><h2>Clinical activity trend</h2><p>Records added by date in the selected report period</p></div><p className="dr-span-legend"><span><i/> Records</span><span><i className="is-done"/> Completed</span></p></div>{loading?<p className="hc-empty">Loading activity trend...</p>:!trend.length?<p className="hc-empty">No activity in this date range.</p>:<div className="ho-trend">{trend.slice(-30).map((item)=><div className="ho-trend-col" key={String(item.record_date).slice(0,10)} title={`${String(item.record_date).slice(0,10)}: ${item.total_records} records, ${item.completed_records} completed`}><div className="ho-trend-bars"><i style={{height:`${Math.max(4,Number(item.total_records||0)/maxTrend*100)}%`}}/><i className="is-done" style={{height:`${Math.max(item.completed_records?4:0,Number(item.completed_records||0)/maxTrend*100)}%`}}/></div><small>{String(item.record_date).slice(5,10)}</small></div>)}</div>}</section>
    <section className="ui-card ui-card--flush"><div className="hc-list-head"><b>Clinical record detail</b><small>{rows.length}{report?.truncated?' of 5,000+':''} matching records · included in PDF and CSV exports</small></div><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Date</th><th>Module</th><th>Patient</th><th>Doctor</th><th>Record</th><th>Status</th><th>Clinical details</th></tr></thead><tbody>{loading?<tr><td colSpan="7" className="hc-empty">Preparing filtered report...</td></tr>:!pageRows.length?<tr><td colSpan="7" className="hc-empty">No clinical records match these report filters.</td></tr>:pageRows.map((row)=><tr key={row.record_id}><td>{String(row.record_date).slice(0,10)}</td><td>{moduleMap.get(row.feature_code)||row.feature_code}</td><td><b>{row.patient_name}</b><small className="dr-subline">{row.patient_code}</small></td><td>{row.doctor_name||'Unassigned'}</td><td><b>{row.title}</b></td><td><StatusChip tone={hoTone(row.status)} label={pretty(row.status)}/></td><td className="ho-detail-cell"><DetailsSummary details={row.details}/></td></tr>)}</tbody></table></div><footer className="hc-pager"><span>Showing {rows.length?(currentPage-1)*pageSize+1:0} to {Math.min(currentPage*pageSize,rows.length)} of {rows.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>setPage((value)=>value-1)}><ChevronLeft size={16}/></button><span>Page {currentPage} of {pages}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Next page" disabled={currentPage>=pages} onClick={()=>setPage((value)=>value+1)}><ChevronRight size={16}/></button></div></footer></section>
    {report?.truncated&&<p className="hc-hint">This report contains more than 5,000 records. Narrow the date range or add filters before exporting.</p>}
  </>;
}
