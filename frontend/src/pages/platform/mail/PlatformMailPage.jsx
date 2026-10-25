import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Copy,ExternalLink,Mail,RefreshCw} from 'lucide-react';
import {toast} from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import '../meetings/PlatformMeetingsPage.css';
const PROVIDERS=[
 {key:'gmail',name:'Gmail',url:'https://console.cloud.google.com/auth/clients',console:'Google Cloud Console',scopes:'openid, email, https://www.googleapis.com/auth/gmail.modify, https://www.googleapis.com/auth/gmail.send',steps:['Create an OAuth client ID for a Web application.','Add the callback URL below under Authorized redirect URIs.','Enable the Gmail API and configure the OAuth consent screen for the requested scopes.']},
 {key:'zoho_mail',name:'Zoho Mail',url:'https://api-console.zoho.com/',console:'Zoho API Console',scopes:'AaaServer.profile.READ, ZohoMail.accounts.READ, ZohoMail.messages.READ, ZohoMail.messages.CREATE',steps:['Create a Server-based Application in the Zoho API Console.','Add the callback URL below as an Authorized Redirect URI.','Choose the Mail scopes listed here and match this page’s data center to the OAuth app.','For users in other data centers, enable Multi-DC. Zoho can require a separate Client Secret for each region.']},
 {key:'outlook_mail',name:'Outlook Mail',url:'https://entra.microsoft.com/',console:'Microsoft Entra admin center',scopes:'openid, profile, email, offline_access, User.Read, Mail.ReadWrite, Mail.Send',steps:['Register a single-tenant or multi-tenant application.','Add the callback URL below as a Web redirect URI.','Add delegated permissions for the scopes listed here and grant consent as required.']},
];
const ZOHO_DATA_CENTERS=[['https://accounts.zoho.com','United States (.com)'],['https://accounts.zoho.in','India (.in)'],['https://accounts.zoho.eu','Europe (.eu)'],['https://accounts.zoho.com.au','Australia (.com.au)'],['https://accounts.zoho.jp','Japan (.jp)'],['https://accounts.zoho.com.cn','China (.com.cn)'],['https://accounts.zohocloud.ca','Canada'],['https://accounts.zoho.sa','Saudi Arabia (.sa)'],['https://accounts.zoho.uk','United Kingdom (.uk)']];
const unwrap=r=>r.data?.data??r.data;
export default function PlatformMailPage(){
 const [active,setActive]=useState('gmail'),[info,setInfo]=useState(null),[id,setId]=useState(''),[secret,setSecret]=useState(''),[accountsServer,setAccountsServer]=useState('https://accounts.zoho.com'),[saving,setSaving]=useState(false),[loading,setLoading]=useState(true),[scroll,setScroll]=useState({left:false,right:false});const ref=useRef(null);const item=PROVIDERS.find(p=>p.key===active)||PROVIDERS[0];
 const load=useCallback(async()=>{setLoading(true);try{const d=unwrap(await axiosClient.get(`/platform/mail/${active}/status`));setInfo(d);setId(d.clientId||'');if(d.accountsServer)setAccountsServer(d.accountsServer);}catch(e){toast.error(e.response?.data?.error?.message||'Could not load mail provider settings.');}finally{setLoading(false);}},[active]);
 useEffect(()=>{setSecret('');load();},[active,load]);
 const updateScroll=()=>{const el=ref.current;if(el)setScroll({left:el.scrollLeft>2,right:el.scrollLeft+el.clientWidth<el.scrollWidth-2});};
 useEffect(()=>{updateScroll();window.addEventListener('resize',updateScroll);return()=>window.removeEventListener('resize',updateScroll);},[]);
 const save=async e=>{e.preventDefault();setSaving(true);try{setInfo(unwrap(await axiosClient.put(`/platform/mail/${active}/config`,{clientId:id,clientSecret:secret,...(active==='zoho_mail'?{accountsServer}:{})})));setSecret('');toast.success(`${item.name} credentials saved securely.`);}catch(e){toast.error(e.response?.data?.error?.message||'Could not save credentials.');}finally{setSaving(false);}};
 const copy=async()=>{try{await navigator.clipboard.writeText(info?.redirectUri||'');toast.success('Callback URL copied.');}catch{toast.error('Could not copy callback URL.');}};
 return <main className="platform-meetings-page">
  <section className="page-head platform-meetings-heading"><div><span className="eyebrow">COMMUNICATION</span><h1>Mail</h1><p>Configure mail providers for client workspaces.</p></div></section>
  <div className="platform-meetings-tabbar"><button type="button" className="platform-meetings-scroll" aria-label="Scroll providers left" disabled={!scroll.left} onClick={()=>ref.current?.scrollBy({left:-220,behavior:'smooth'})}><ChevronLeft size={17}/></button><nav ref={ref} className="platform-meetings-tabs" aria-label="Mail providers" onScroll={updateScroll}>{PROVIDERS.map(p=><button key={p.key} type="button" role="tab" aria-selected={active===p.key} className={active===p.key?'active':''} onClick={()=>setActive(p.key)}><Mail size={16}/><span>{p.name}</span></button>)}</nav><button type="button" className="platform-meetings-scroll" aria-label="Scroll providers right" disabled={!scroll.right} onClick={()=>ref.current?.scrollBy({left:220,behavior:'smooth'})}><ChevronRight size={17}/></button></div>
  {loading?<section className="card" style={{padding:24}}>Loading {item.name} settings…</section>:<div className="zoom-setup-grid">
   <div className="zoom-setup-left">
    <section className="zoom-config-card card">
     <header className="zoom-card-heading"><div><span className="eyebrow">{item.name.toUpperCase()} APP</span><h2>Client credentials</h2><p>Save the shared OAuth app credentials for client workspaces. Each workspace authorizes its own mailbox.</p></div><div className={`zoom-connection-pill ${info?.configured?'connected':''}`}>{info?.configured?<><Check size={14}/> Configured</>:'Not configured'}</div></header>
     <form className="zoom-credentials-form" onSubmit={save}><label>Client ID<input value={id} onChange={e=>setId(e.target.value)} autoComplete="off" required placeholder={`Paste ${item.name} Client ID`}/></label>{active==='zoho_mail'&&<label>Zoho Accounts data center<select value={accountsServer} onChange={e=>setAccountsServer(e.target.value)} style={{width:'100%',minHeight:39,padding:'8px 10px',border:'1px solid #dfe4ea',borderRadius:8,color:'#273342',font:'inherit',fontSize:12}}>{ZOHO_DATA_CENTERS.map(([url,label])=><option key={url} value={url}>{label}</option>)}</select></label>}<label>Client Secret<input type="password" value={secret} onChange={e=>setSecret(e.target.value)} autoComplete="new-password" placeholder={info?.secretConfigured?'Saved securely — enter only to replace':'Paste Client Secret'} required={!info?.secretConfigured}/></label><div className="zoom-credentials-actions"><button className="primary" type="submit" disabled={saving}>{saving?'Saving…':'Save credentials'}</button></div></form>
    </section>
    <section className="zoom-callback-card card"><div><span className="eyebrow">OAUTH CALLBACK</span><h2>Register redirect URL</h2><p>Copy this exact URL into the OAuth app's authorized redirect URI list.</p></div><div className="zoom-callback-value"><code>{info?.redirectUri||'Loading…'}</code><button type="button" onClick={copy} disabled={!info?.redirectUri}><Copy size={15}/> Copy</button></div></section>
   </div>
   <aside className="zoom-guide-card card">
    <div className="zoom-guide-title"><Mail size={19}/><div><span className="eyebrow">SETUP GUIDE</span><h2>Connect {item.name} step by step</h2></div></div>
    <a className="zoom-console-link" href={item.url} target="_blank" rel="noreferrer">Open {item.console}<ExternalLink size={15}/></a>
    <ol className="zoom-guide-steps">{item.steps.map(step=><li key={step}><span>{step}</span></li>)}<li><span>Copy the callback URL and register it with your OAuth app.</span></li><li><span>Enter the Client ID and Client Secret, then click <b>Save credentials</b>.</span></li><li><span>Enable this mail provider for a client workspace. Its administrator can then connect from <b>Workspace Settings → Integrations</b>.</span></li></ol>
    <p className="zoom-guide-note"><b>Requested scopes:</b> {item.scopes}</p>
    <div className="zoom-credentials-actions"><button type="button" className="zoom-refresh-button" onClick={load}><RefreshCw size={14}/> Refresh status</button></div>
   </aside>
  </div>}
 </main>;
}
