import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CalendarDays, ChevronLeft, ChevronRight, Download, Eye, FileBarChart2, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, UserRound, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import './HealthcareOphthalmologyPage.css';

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
  'surgery-planning': { title: 'Surgery & Procedure Planning', description: 'Plan ophthalmic procedures, schedule the care team, and track follow-up.', statuses: ['planned','scheduled','in_progress','completed','cancelled'], titleField: 'procedure', fields: [
    ['procedure','Procedure','select',['Cataract surgery (phacoemulsification)','Cataract extraction','YAG laser capsulotomy','Retinal laser procedure','Intravitreal injection','Glaucoma procedure','Pterygium excision','Corneal procedure','Other procedure']], ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['surgeon','Surgeon','doctor'], ['anesthesia','Anesthesia / preparation','select',['Topical anesthesia','Local anesthesia','Regional anesthesia','General anesthesia','Sedation with local anesthesia','Not recorded']], ['preoperativeStatus','Pre-operative checklist','select',['Not started','In progress','Ready']], ['followUpDate','Follow-up date','date'], ['notes','Planning checklist note','select',['Pre-operative assessment pending','Pre-operative assessment complete','Consent documented','Patient instructions reviewed','No additional note']],
  ] },
  'optical-prescription': { title: 'Optical & Prescription', description: 'Create and track eyewear prescriptions and lens recommendations.', statuses: ['active','issued','expired','cancelled'], titleField: 'prescriptionType', fields: [
    ['prescriptionType','Prescription type','select',['Distance','Reading','Bifocal','Progressive','Computer use','Contact lens']], ['eye','Eye','select',['Both eyes','Right (OD)','Left (OS)']], ['sphere','Sphere (SPH)','select',steppedOptions(-20,20,0.25)], ['cylinder','Cylinder (CYL)','select',steppedOptions(-10,10,0.25)], ['axis','Axis (degrees)','select',Array.from({length:181},(_,value)=>String(value))], ['addition','Addition (ADD)','select',steppedOptions(0,6,0.25)], ['pupillaryDistance','Pupillary distance (mm)','select',steppedOptions(40,80,0.5,1)], ['lensType','Lens / coating recommendation','select',['Single vision','Bifocal','Progressive','Computer lens','Contact lens','Photochromic','Polycarbonate','Anti-reflective coating','Other lens type']], ['validUntil','Valid until','date'], ['notes','Prescription note','select',['Prescription issued','Collection pending','Lens care instructions reviewed','Follow-up advised','No additional note']],
  ] },
};
const REPORTS = [['hc_ophthalmology_vision_tests','Vision & Refraction Tests'],['hc_ophthalmology_eye_examination','Eye Examination'],['hc_ophthalmology_diagnostics_imaging','Diagnostics & Imaging'],['hc_ophthalmology_treatment_plan','Diagnosis & Treatment Plan'],['hc_ophthalmology_surgery_planning','Surgery & Procedure Planning'],['hc_ophthalmology_optical_prescription','Optical & Prescription']];
const PAGE_SIZE = 10;
const unwrap = (response) => response.data?.data ?? response.data;
const blankForm = () => ({ patientId: '', doctorId: '', recordDate: today, title: '', status: 'active', details: {} });
const pretty = (value) => String(value || '').replaceAll('_',' ').replace(/\b\w/g,(letter) => letter.toUpperCase());

export default function HealthcareOphthalmologyPage() {
  const { feature } = useParams();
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
  const openNew = () => { setEditing(null);setForm(blankForm());setModal(true); };
  const openEdit = (row) => { setEditing(row.record_id);setForm({patientId:row.patient_id,doctorId:row.doctor_id || '',recordDate:String(row.record_date).slice(0,10),title:row.title,status:row.status,details:row.details || {}});setModal(true); };
  const setDetail = (key,value) => setForm((old) => ({...old,title:config?.titleField===key?value:old.title,details:{...old.details,[key]:value}}));
  const save = async (event) => {
    event.preventDefault();setSaving(true);
    try { const body={...form,doctorId:form.doctorId || null}; if(editing) await axiosClient.put(`${endpoint}/${editing}`,body);else await axiosClient.post(endpoint,body); toast.success(editing?'Record updated.':'Record saved.');setModal(false);await load(); }
    catch(error){toast.error(error.response?.data?.error?.message || 'Could not save the record.');} finally{setSaving(false);}
  };
  const toggleActive = async (row) => { const isActive=!row.is_active;try{await axiosClient.patch(`${endpoint}/${row.record_id}/active`,{isActive});toast.success(isActive?'Record activated.':'Record deactivated.');await load();}catch(error){toast.error(error.response?.data?.error?.message || 'Could not update record status.');} };

  if (!config && feature !== 'reports') return <main className="healthcare-ophthalmology"><h1>Ophthalmology section not found</h1></main>;
  const title=feature==='reports'?'Ophthalmology Reports':config.title;
  const description=feature==='reports'?'Review activity and open work across Ophthalmology modules.':config.description;
  return <main className="healthcare-ophthalmology page-content">
    <header className="ho-header"><div><span className="ho-eyebrow"><Eye size={14}/> HEALTHCARE · OPHTHALMOLOGY</span><h1>{title}</h1><p>{description}</p></div>{feature!=='reports'&&<button className="ho-primary" onClick={openNew}><Plus size={17}/> New record</button>}</header>
    {feature==='reports'?<ReportView report={report} loading={loading} filters={{from:reportFrom,to:reportTo,feature:reportFeature,doctor:reportDoctor,status:reportStatus,search:reportSearch}} onChange={(key,value)=>({from:setReportFrom,to:setReportTo,feature:setReportFeature,doctor:setReportDoctor,status:setReportStatus,search:setReportSearch}[key]?.(value))} onReset={()=>{setReportFrom('');setReportTo('');setReportFeature('all');setReportDoctor('all');setReportStatus('all');setReportSearch('');setReportSearchApplied('');setPage(1);}} onRefresh={load}/>:<>
      <section className="ho-stats"><article><span>Total records</span><strong>{records.length}</strong></article><article><span>Active</span><strong>{records.filter((r)=>r.is_active).length}</strong></article><article><span>Open items</span><strong>{records.filter((r)=>r.is_active&&['ordered','scheduled','planned','in_progress','follow_up'].includes(r.status)).length}</strong></article><article><span>Patients</span><strong>{new Set(records.map((r)=>r.patient_id)).size}</strong></article></section>
      <section className="ho-table-card card">
        <div className="ho-toolbar"><label><Search size={16}/><input placeholder="Search patient, doctor, title, or status" value={search} onChange={(e)=>{setSearch(e.target.value);setPage(1);}}/></label><span>{filtered.length} record{filtered.length===1?'':'s'}</span></div>
        <div className="ho-filters"><select aria-label="Filter workflow status" value={statusFilter} onChange={(e)=>{setStatusFilter(e.target.value);setPage(1);}}><option value="all">All workflow statuses</option>{(config.statuses||['active','completed','cancelled']).map((s)=><option key={s} value={s}>{pretty(s)}</option>)}</select><select aria-label="Filter active status" value={activeFilter} onChange={(e)=>{setActiveFilter(e.target.value);setPage(1);}}><option value="all">Active and inactive</option><option value="active">Active only</option><option value="inactive">Inactive only</option></select><select aria-label="Filter doctor" value={doctorFilter} onChange={(e)=>{setDoctorFilter(e.target.value);setPage(1);}}><option value="all">All doctors</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}</select><select aria-label="Filter eye" value={eyeFilter} onChange={(e)=>{setEyeFilter(e.target.value);setPage(1);}}><option value="all">Both / all eyes</option>{eyeOptions.map((eye)=><option key={eye} value={eye}>{eye}</option>)}</select><label className="ho-date-filter">From<input aria-label="Date from" type="date" value={dateFrom} onChange={(e)=>{setDateFrom(e.target.value);setPage(1);}}/></label><label className="ho-date-filter">To<input aria-label="Date to" type="date" value={dateTo} onChange={(e)=>{setDateTo(e.target.value);setPage(1);}}/></label><button className="ho-reset" type="button" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button></div>
        <div className="ho-table-wrap"><table><thead><tr><th>Record</th><th>Patient</th><th>Doctor</th><th>Date</th><th>Workflow status</th><th>Active</th><th>Clinical details</th><th>Actions</th></tr></thead><tbody>{loading?<tr><td colSpan="8" className="ho-empty">Loading records…</td></tr>:!filtered.length?<tr><td colSpan="8" className="ho-empty">No records match these filters.</td></tr>:visibleRows.map((row)=><tr key={row.record_id}><td><strong>{row.title}</strong><small>{row.patient_code || row.record_id.slice(0,8)}</small></td><td><span className="ho-person"><UserRound size={15}/>{row.patient_name}</span></td><td>{row.doctor_name || '—'}</td><td><span className="ho-date"><CalendarDays size={14}/>{String(row.record_date).slice(0,10)}</span></td><td><span className={`ho-status ${row.status}`}>{pretty(row.status)}</span></td><td><span className={`ho-status ${row.is_active?'active':'inactive'}`}>{row.is_active?'Active':'Inactive'}</span></td><td><DetailsSummary details={row.details}/></td><td><div className="ho-actions"><button type="button" aria-label={`Edit ${row.title}`} title="Edit" onClick={()=>openEdit(row)}><Pencil size={15}/></button><button type="button" aria-label={`${row.is_active?'Deactivate':'Activate'} ${row.title}`} title={row.is_active?'Deactivate':'Activate'} onClick={()=>toggleActive(row)}>{row.is_active?<ToggleRight size={19}/>:<ToggleLeft size={19}/>}</button></div></td></tr>)}</tbody></table></div>
        <footer className="ho-pagination"><span>Showing {filtered.length?(currentPage-1)*PAGE_SIZE+1:0}–{Math.min(currentPage*PAGE_SIZE,filtered.length)} of {filtered.length}</span><div><button type="button" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>setPage((p)=>p-1)}><ChevronLeft size={17}/></button><span>Page {currentPage} of {pageCount}</span><button type="button" aria-label="Next page" disabled={currentPage>=pageCount} onClick={()=>setPage((p)=>p+1)}><ChevronRight size={17}/></button></div></footer>
      </section>
    </>}
    {modal&&<div className="ho-overlay" onMouseDown={(e)=>{if(e.target===e.currentTarget)setModal(false);}}><section className="ho-modal card" role="dialog" aria-modal="true" aria-labelledby="ho-modal-title"><header><div><span className="ho-eyebrow">OPHTHALMOLOGY RECORD</span><h2 id="ho-modal-title">{editing?'Edit record':'New record'}</h2></div><button className="ho-close" aria-label="Close" onClick={()=>setModal(false)}><X size={19}/></button></header><form onSubmit={save}>
      <label>Patient<select required value={form.patientId} onChange={(e)=>setForm((old)=>({...old,patientId:e.target.value}))}><option value="">Select patient</option>{options.patients.map((p)=><option key={p.patient_id} value={p.patient_id}>{p.patient_name} · {p.patient_code}</option>)}</select></label>
      <label>Doctor<select value={form.doctorId} onChange={(e)=>setForm((old)=>({...old,doctorId:e.target.value}))}><option value="">Not assigned</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}{d.specialty?` · ${d.specialty}`:''}</option>)}</select></label>
      {!config.titleField&&<label>Record title<input required maxLength="240" value={form.title} onChange={(e)=>setForm((old)=>({...old,title:e.target.value}))} placeholder={`e.g. ${config.title}`}/></label>}
      <label>Record date<input required type="date" value={form.recordDate} onChange={(e)=>setForm((old)=>({...old,recordDate:e.target.value}))}/></label>
      <label>Status<select value={form.status} onChange={(e)=>setForm((old)=>({...old,status:e.target.value}))}>{(config.statuses || ['active','completed','cancelled']).map((s)=><option key={s} value={s}>{pretty(s)}</option>)}</select></label>
      {config.fields.map(([key,label,type,choices])=><label className={type==='textarea'?'ho-wide':''} key={key}>{label}{type==='textarea'?<textarea rows="3" value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}/>:type==='select'?<select required={config.titleField===key} value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}><option value="">Select</option>{choices.map((v)=><option key={v} value={v}>{v}</option>)}</select>:type==='doctor'?<select value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}><option value="">Select surgeon</option>{options.doctors.map((d)=><option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}</select>:<input type={type} step={type==='number'?'0.25':undefined} value={form.details[key]||''} onChange={(e)=>setDetail(key,e.target.value)}/>}</label>)}
      <footer className="ho-form-actions"><button type="button" className="ho-secondary" onClick={()=>setModal(false)}>Cancel</button><button className="ho-primary" disabled={saving}>{saving?'Saving…':editing?'Save changes':'Save record'}</button></footer>
    </form></section></div>}
  </main>;
}

function DetailsSummary({details={}}){const items=Object.entries(details).filter(([,v])=>v!==''&&v!==null&&v!==undefined).slice(0,2);return <span className="ho-details">{items.length?items.map(([k,v])=>`${pretty(k)}: ${v}`).join(' · '):'—'}</span>;}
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
  const exportCsv=()=>{
    if(!rows.length)return;
    if(report?.truncated){toast.info('Narrow the report filters below 5,000 records before exporting.');return;}
    const columns=['Record date','Module','Patient','Patient ID','Doctor','Title','Status','Clinical details'];
    const values=(row)=>[String(row.record_date).slice(0,10),moduleMap.get(row.feature_code)||row.feature_code,row.patient_name,row.patient_code,row.doctor_name||'',row.title,row.status,JSON.stringify(row.details||{})];
    const quote=(value)=>`"${String(value??'').replaceAll('"','""')}"`;
    const csv=[columns.map(quote).join(','),...rows.map((row)=>values(row).map(quote).join(','))].join('\n');
    const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='ophthalmology-report.csv';link.click();URL.revokeObjectURL(url);
  };
  const exportPdf=async()=>{
    if(!rows.length)return;
    if(report?.truncated){toast.info('Narrow the report filters below 5,000 records before exporting.');return;}
    setPdfLoading(true);
    try{
      const {default:html2pdf}=await import('html2pdf.js');
      const escape=(value)=>String(value??'\u2014').replace(/[&<>"']/g,(char)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
      const tableRows=rows.map((row)=>`<tr><td>${escape(String(row.record_date).slice(0,10))}</td><td>${escape(moduleMap.get(row.feature_code)||row.feature_code)}</td><td>${escape(row.patient_name)} (${escape(row.patient_code)})</td><td>${escape(row.doctor_name||'Unassigned')}</td><td>${escape(row.title)}</td><td>${escape(pretty(row.status))}</td><td>${escape(JSON.stringify(row.details||{}))}</td></tr>`).join('');
      const container=document.createElement('div');
      container.innerHTML=`<header style="font-family:Arial;color:#173b62;border-bottom:2px solid #2b78b8;padding-bottom:14px;margin-bottom:16px"><div style="font-size:10px;letter-spacing:1px;color:#61758c">HEALTHCARE ? OPHTHALMOLOGY</div><h1 style="font-size:23px;margin:6px 0">Ophthalmology Clinical Activity Report</h1><div style="font-size:10px;color:#64748b">${escape(filters.from||'All dates')} to ${escape(filters.to||'Present')} / ${rows.length} records / Generated ${escape(new Date().toLocaleString())}</div></header><div style="display:flex;gap:18px;margin:0 0 15px;font:11px Arial;color:#354a60"><b>Total records: ${escape(summary.total_records||0)}</b><b>Patients: ${escape(summary.patients_seen||0)}</b><b>Open items: ${escape(summary.open_items||0)}</b><b>Completed: ${escape(summary.completed_records||0)}</b></div><table style="width:100%;border-collapse:collapse;font:8px Arial;color:#243247"><thead><tr>${['Date','Module','Patient','Doctor','Record','Status','Details'].map((label)=>`<th style="background:#edf4fb;text-align:left;padding:6px;border:1px solid #d7e0e9">${label}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>`;
      const style=document.createElement('style');style.textContent='td{padding:5px;border:1px solid #d7e0e9;vertical-align:top;overflow-wrap:anywhere}tr{page-break-inside:avoid}';container.prepend(style);
      await html2pdf().set({margin:10,filename:'ophthalmology-clinical-activity-report.pdf',image:{type:'jpeg',quality:.95},html2canvas:{scale:2,backgroundColor:'#fff'},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'},pagebreak:{mode:['css','legacy'],avoid:['tr']}}).from(container).save();
      toast.success('Ophthalmology PDF report downloaded.');
    }catch(error){toast.error(error.message||'Could not create the PDF report.');}
    finally{setPdfLoading(false);}
  };
  const update=(key,value)=>{setPage(1);onChange(key,value);};
  return <div className="ho-report-workspace">
    <section className="ho-report-hero"><div><span className="ho-report-kicker">OPHTHALMIC CARE | REPORTING CENTER</span><h2>Clinical reports & analytics</h2><p>Review activity across ophthalmology services, find clinical records, and export the filtered report.</p></div><div className="ho-report-actions"><button type="button" className="ho-secondary" onClick={exportCsv} disabled={!rows.length||report?.truncated}><Download size={15}/> CSV</button><button type="button" className="ho-primary" onClick={exportPdf} disabled={!rows.length||report?.truncated||pdfLoading}><Download size={15}/>{pdfLoading?'Preparing PDF...':'Download PDF'}</button></div></section>
    <section className="ho-report-filter-card card"><div className="ho-report-filter-heading"><div><h3>Report filters</h3><p>Apply dates and clinical filters to the summary and records below.</p></div><button className="ho-reset" type="button" onClick={onReset}><RotateCcw size={14}/> Reset</button></div><div className="ho-report-filters"><label>From date<input type="date" max={filters.to||undefined} value={filters.from} onChange={(event)=>update('from',event.target.value)}/></label><label>To date<input type="date" min={filters.from||undefined} value={filters.to} onChange={(event)=>update('to',event.target.value)}/></label><label>Ophthalmology module<select value={filters.feature} onChange={(event)=>update('feature',event.target.value)}><option value="all">All modules</option>{REPORTS.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label><label>Doctor<select value={filters.doctor} onChange={(event)=>update('doctor',event.target.value)}><option value="all">All doctors</option>{doctors.map((doctor)=><option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name}</option>)}</select></label><label>Status<select value={filters.status} onChange={(event)=>update('status',event.target.value)}><option value="all">All statuses</option>{['active','ordered','scheduled','planned','in_progress','follow_up','completed','issued','expired','cancelled'].map((status)=><option key={status} value={status}>{pretty(status)}</option>)}</select></label><label className="ho-report-search"><Search size={15}/><input type="search" value={filters.search} onChange={(event)=>update('search',event.target.value)} placeholder="Search patient, record, or clinical detail"/></label><button type="button" className="ho-primary" onClick={onRefresh} disabled={loading}><FileBarChart2 size={15}/>{loading?'Updating?':'Update report'}</button></div></section>
    <section className="ho-report-kpis"><article><small>Clinical records</small><strong>{loading?'\u2014':summary.total_records||0}</strong><span>Matching filters</span></article><article><small>Patients represented</small><strong>{loading?'\u2014':summary.patients_seen||0}</strong><span>Unique patient records</span></article><article><small>Open care items</small><strong>{loading?'\u2014':summary.open_items||0}</strong><span>Ordered, planned or follow-up</span></article><article><small>Completed records</small><strong>{loading?'\u2014':summary.completed_records||0}</strong><span>Marked completed</span></article><article><small>Records today</small><strong>{loading?'\u2014':summary.records_today||0}</strong><span>Current date</span></article></section>
    <section className="ho-report-analytics"><article className="ho-analytics-card card"><div className="ho-analytics-heading"><div><h3>Activity by service</h3><p>Record volume and open care items by module</p></div></div>{loading?<p className="ho-report-empty">Loading service activity...</p>:!modules.length?<p className="ho-report-empty">No records match these filters.</p>:<div className="ho-module-chart">{modules.map((item)=><div className="ho-module-row" key={item.feature_code}><div className="ho-module-label"><strong>{moduleMap.get(item.feature_code)||item.feature_code}</strong><span>{item.total_records} records / {item.open_items} open / {item.completed_records} completed</span></div><div className="ho-module-track"><i style={{width:`${Math.max(3,Number(item.total_records||0)/maxModule*100)}%`}}/></div><b>{item.total_records}</b></div>)}</div>}</article><article className="ho-analytics-card card"><div className="ho-analytics-heading"><div><h3>Status distribution</h3><p>Workflow state for matching records</p></div></div>{loading?<p className="ho-report-empty">Loading status summary...</p>:!statuses.length?<p className="ho-report-empty">No status data available.</p>:<div className="ho-status-breakdown">{statuses.map((item)=><div key={item.status}><span className={`ho-status ${item.status}`}>{pretty(item.status)}</span><strong>{item.total_records}</strong></div>)}</div>}</article></section>
    <section className="ho-analytics-card card"><div className="ho-analytics-heading"><div><h3>Clinical activity trend</h3><p>Records added by date in the selected report period</p></div><span className="ho-chart-legend"><i/> Records <i className="completed"/> Completed</span></div>{loading?<p className="ho-report-empty">Loading activity trend...</p>:!trend.length?<p className="ho-report-empty">No activity in this date range.</p>:<div className="ho-trend-chart">{trend.slice(-30).map((item)=><div className="ho-trend-column" key={String(item.record_date).slice(0,10)} title={`${String(item.record_date).slice(0,10)}: ${item.total_records} records, ${item.completed_records} completed`}><div className="ho-trend-bars"><i style={{height:`${Math.max(4,Number(item.total_records||0)/maxTrend*100)}%`}}/><i className="completed" style={{height:`${Math.max(item.completed_records?4:0,Number(item.completed_records||0)/maxTrend*100)}%`}}/></div><small>{String(item.record_date).slice(5,10)}</small></div>)}</div>}</section>
    <section className="ho-analytics-card ho-report-table-card card"><div className="ho-analytics-heading"><div><h3>Clinical record detail</h3><p>{rows.length}{report?.truncated?' of 5,000+':''} matching records / Included in PDF and CSV exports</p></div><button type="button" className="ho-secondary" onClick={exportCsv} disabled={!rows.length||report?.truncated}><Download size={14}/> Export CSV</button></div><div className="ho-table-wrap"><table><thead><tr><th>Date</th><th>Module</th><th>Patient</th><th>Doctor</th><th>Record</th><th>Status</th><th>Clinical details</th></tr></thead><tbody>{loading?<tr><td colSpan="7" className="ho-empty">Preparing filtered report...</td></tr>:!pageRows.length?<tr><td colSpan="7" className="ho-empty">No clinical records match these report filters.</td></tr>:pageRows.map((row)=><tr key={row.record_id}><td>{String(row.record_date).slice(0,10)}</td><td>{moduleMap.get(row.feature_code)||row.feature_code}</td><td><strong>{row.patient_name}</strong><small>{row.patient_code}</small></td><td>{row.doctor_name||'Unassigned'}</td><td><strong>{row.title}</strong></td><td><span className={`ho-status ${row.status}`}>{pretty(row.status)}</span></td><td><DetailsSummary details={row.details}/></td></tr>)}</tbody></table></div><footer className="ho-pagination"><span>Showing {rows.length?(currentPage-1)*pageSize+1:0} to {Math.min(currentPage*pageSize,rows.length)} of {rows.length}</span><div><button type="button" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>setPage((value)=>value-1)}><ChevronLeft size={17}/></button><span>Page {currentPage} of {pages}</span><button type="button" aria-label="Next page" disabled={currentPage>=pages} onClick={()=>setPage((value)=>value+1)}><ChevronRight size={17}/></button></div></footer></section>
    {report?.truncated&&<p className="ho-report-limit">This report contains more than 5,000 records. Narrow the date range or add filters before exporting.</p>}
  </div>;
}
