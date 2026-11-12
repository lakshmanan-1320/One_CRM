const crypto = require('crypto');
const db = require('../../../infrastructure/masterDb');
const { resolveById } = require('../../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../../infrastructure/tenant/TenantConnectionManager');

const CODE = 'comm_whatsapp';
const GRAPH_DEFAULT = 'v26.0';
let schemaReady;
function key() {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY || '';
  const bytes = /^[a-f\d]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (bytes.length !== 32) { const e = new Error('INTEGRATION_ENCRYPTION_KEY must be configured.'); e.status = 503; throw e; }
  return bytes;
}
function seal(value) { const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',key(),iv), body=Buffer.concat([c.update(String(value),'utf8'),c.final()]); return ['v1',iv.toString('base64'),c.getAuthTag().toString('base64'),body.toString('base64')].join('.'); }
function open(value) { const [,iv,tag,body]=String(value).split('.'),d=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64'));d.setAuthTag(Buffer.from(tag,'base64'));return Buffer.concat([d.update(Buffer.from(body,'base64')),d.final()]).toString(); }
function templateBodyComponent(text) {
 const numbers=[...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map((match)=>Number(match[1])))].sort((a,b)=>a-b);
 if(numbers.some((number,index)=>number!==index+1))throw Object.assign(new Error('Template placeholders must be numbered in order, starting with {{1}}.'),{status:400});
 return {type:'BODY',text,...(numbers.length?{example:{body_text:[numbers.map((number)=>`Example ${number}`)]}}:{})};
}
async function ensureSchema() {
 if (!schemaReady) schemaReady=(async()=>{
  await db.query(`CREATE TABLE IF NOT EXISTS public.whatsapp_app_config (
   id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(id), app_id TEXT NOT NULL, app_secret_encrypted TEXT NOT NULL,
   signup_config_id TEXT NOT NULL, verify_token_encrypted TEXT, graph_version TEXT NOT NULL DEFAULT '${GRAPH_DEFAULT}',
   updated_by UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.query("UPDATE public.whatsapp_app_config SET graph_version='v26.0' WHERE graph_version='v23.0'");
  await db.query(`CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
   tenant_id UUID PRIMARY KEY REFERENCES public.tenants(tenant_id) ON DELETE CASCADE, waba_id TEXT NOT NULL,
   phone_number_id TEXT NOT NULL UNIQUE, display_phone_number TEXT, business_name TEXT,
   access_token_encrypted TEXT NOT NULL, connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.query(`CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
   tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE, message_id TEXT NOT NULL,
   phone_number_id TEXT NOT NULL, wa_id TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound')),
   message_type TEXT NOT NULL DEFAULT 'text', body TEXT, status TEXT NOT NULL DEFAULT 'sent', timestamp TIMESTAMPTZ NOT NULL,
   contact_name TEXT, lead_id UUID, contact_id UUID, error_details JSONB,
   opt_in_confirmed_at TIMESTAMPTZ, opt_in_confirmed_by UUID, PRIMARY KEY(tenant_id,message_id))`);
  await db.query('ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS error_details JSONB');
  await db.query('ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS opt_in_confirmed_at TIMESTAMPTZ');
  await db.query('ALTER TABLE public.whatsapp_messages ADD COLUMN IF NOT EXISTS opt_in_confirmed_by UUID');
  await db.query('CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_tenant_time ON public.whatsapp_messages(tenant_id,timestamp DESC)');
  await db.query('ALTER TABLE public.whatsapp_app_config ALTER COLUMN verify_token_encrypted DROP NOT NULL');
  await db.query(`INSERT INTO public.module_definitions(id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
   SELECT gen_random_uuid(),'WhatsApp','comm_whatsapp','WhatsApp Business Cloud API integration','core','COMMON',false,true,id,3,'{"industries":["all"]}'::jsonb FROM public.module_definitions WHERE code='communication'
   ON CONFLICT(code) DO UPDATE SET active=true,parent_id=EXCLUDED.parent_id,updated_at=NOW()`);
 })().catch(e=>{schemaReady=null;throw e;});
 await schemaReady;
}
function callbackUri() { let base=(process.env.WHATSAPP_PUBLIC_API_URL||process.env.PUBLIC_API_URL||`http://localhost:${process.env.PORT||5000}`).replace(/\/$/,'');if(process.env.NODE_ENV==='production'){try{const url=new URL(base);if(url.protocol==='http:'){url.protocol='https:';base=url.origin;}}catch{/* Keep malformed environment values visible so they can be corrected. */}}return `${base}/api/platform/whatsapp/webhook`; }
async function status() { await ensureSchema();const {rows}=await db.query('SELECT app_id,app_secret_encrypted,signup_config_id,graph_version FROM public.whatsapp_app_config WHERE id=true');const c=rows[0];const webhookUrl=callbackUri();let webhookPublic=false;try{const url=new URL(webhookUrl);webhookPublic=url.protocol==='https:'&&!['localhost','127.0.0.1','::1'].includes(url.hostname);}catch{/* Invalid PUBLIC_API_URL remains visible for correction in environment settings. */}return {configured:!!c,appId:c?.app_id||'',appSecretConfigured:!!c?.app_secret_encrypted,signupConfigId:c?.signup_config_id||'',verifyTokenConfigured:!!process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,verifyTokenSource:'environment',graphVersion:c?.graph_version||GRAPH_DEFAULT,webhookUrl,webhookPublic}; }
async function saveConfig(body,userId) { await ensureSchema();const old=(await db.query('SELECT * FROM public.whatsapp_app_config WHERE id=true')).rows[0];const appId=String(body.appId||old?.app_id||'').trim(),configId=String(body.signupConfigId||old?.signup_config_id||'').trim(),secret=String(body.appSecret||'').trim();if(!appId||!configId||(!secret&&!old?.app_secret_encrypted)){const e=new Error('Enter the Meta App ID, Embedded Signup Configuration ID, and App Secret.');e.status=400;throw e;}const version=String(body.graphVersion||old?.graph_version||GRAPH_DEFAULT).trim();if(!/^v\d+\.\d+$/.test(version)){const e=new Error('Graph API version must look like v26.0.');e.status=400;throw e;}await db.query(`INSERT INTO public.whatsapp_app_config(id,app_id,app_secret_encrypted,signup_config_id,graph_version,updated_by) VALUES(true,$1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET app_id=EXCLUDED.app_id,app_secret_encrypted=EXCLUDED.app_secret_encrypted,signup_config_id=EXCLUDED.signup_config_id,graph_version=EXCLUDED.graph_version,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,[appId,secret?seal(secret):old.app_secret_encrypted,configId,version,userId]);return status(); }
async function enableTenant(tenantId,enabled) { await ensureSchema();const exists=await db.query('SELECT 1 FROM public.tenants WHERE tenant_id=$1',[tenantId]);if(!exists.rowCount){const e=new Error('Workspace was not found.');e.status=404;throw e;}await db.query(`INSERT INTO public.tenant_features(tenant_id,feature_code,enabled) VALUES($1,$2,$3) ON CONFLICT(tenant_id,feature_code) DO UPDATE SET enabled=EXCLUDED.enabled`,[tenantId,CODE,enabled]);return {tenantId,enabled}; }
async function tenants() { await ensureSchema();const {rows}=await db.query(`SELECT t.tenant_id AS "tenantId",t.tenant_name AS "tenantName",COALESCE(tf.enabled,false) AS enabled,(c.tenant_id IS NOT NULL) AS connected,c.display_phone_number AS "phoneNumber" FROM public.tenants t LEFT JOIN public.tenant_features tf ON tf.tenant_id=t.tenant_id AND tf.feature_code=$1 LEFT JOIN public.whatsapp_connections c ON c.tenant_id=t.tenant_id ORDER BY t.tenant_name`,[CODE]);return rows; }
async function entitled(tenantId) { await ensureSchema();const {rows}=await db.query(`SELECT tf.enabled FROM public.tenant_features tf WHERE tf.tenant_id=$1 AND tf.feature_code=$2`,[tenantId,CODE]);if(!rows[0]?.enabled){const e=new Error('WhatsApp is not enabled for this workspace. Contact your administrator.');e.status=403;throw e;} }
async function connect(tenantId,body) { await entitled(tenantId);const cfg=(await db.query('SELECT app_id,signup_config_id FROM public.whatsapp_app_config WHERE id=true')).rows[0];if(!cfg){const e=new Error('WhatsApp has not been configured by your Super Admin.');e.status=400;throw e;}const code=String(body.code||'');const wabaId=String(body.wabaId||'');const phoneId=String(body.phoneNumberId||'');const pin=String(body.pin||'');if(!code||!wabaId||!phoneId){const e=new Error('Meta signup did not return its authorization code, WhatsApp Business Account, and phone number.');e.status=400;throw e;}if(!/^\d{6}$/.test(pin)){const e=new Error('Enter the six-digit WhatsApp registration PIN to activate this number for Cloud API.');e.status=400;throw e;}const app=(await db.query('SELECT app_secret_encrypted,graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];const tokenUrl=new URL(`https://graph.facebook.com/${app.graph_version}/oauth/access_token`);tokenUrl.searchParams.set('client_id',cfg.app_id);tokenUrl.searchParams.set('client_secret',open(app.app_secret_encrypted));tokenUrl.searchParams.set('code',code);const tr=await fetch(tokenUrl);const td=await tr.json();if(!tr.ok||!td.access_token)throw Object.assign(new Error(td.error?.message||'Meta authorization code exchange failed.'),{status:400});const verify=await fetch(`https://graph.facebook.com/${app.graph_version}/${encodeURIComponent(wabaId)}/subscribed_apps`,{method:'POST',headers:{Authorization:`Bearer ${td.access_token}`}});const vd=await verify.json();if(!verify.ok)throw Object.assign(new Error(vd.error?.message||'Could not subscribe this WhatsApp Business Account to CRM webhooks.'),{status:400});const phone=await fetch(`https://graph.facebook.com/${app.graph_version}/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name`,{headers:{Authorization:`Bearer ${td.access_token}`}});const pd=await phone.json();if(!phone.ok)throw Object.assign(new Error(pd.error?.message||'Could not read the connected WhatsApp phone number.'),{status:400});const registration=await fetch(`https://graph.facebook.com/${app.graph_version}/${encodeURIComponent(phoneId)}/register`,{method:'POST',headers:{Authorization:`Bearer ${td.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',pin})});const rd=await registration.json();if(!registration.ok)throw Object.assign(new Error(rd.error?.message||'Meta could not register this phone number for WhatsApp Cloud API.'),{status:400});await db.query(`INSERT INTO public.whatsapp_connections(tenant_id,waba_id,phone_number_id,display_phone_number,business_name,access_token_encrypted) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id) DO UPDATE SET waba_id=EXCLUDED.waba_id,phone_number_id=EXCLUDED.phone_number_id,display_phone_number=EXCLUDED.display_phone_number,business_name=EXCLUDED.business_name,access_token_encrypted=EXCLUDED.access_token_encrypted,updated_at=NOW()`,[tenantId,wabaId,phoneId,pd.display_phone_number||'',pd.verified_name||'',seal(td.access_token)]);return {connected:true,phoneNumber:pd.display_phone_number||'',businessName:pd.verified_name||''}; }
async function connection(tenantId) { await entitled(tenantId);const {rows}=await db.query('SELECT display_phone_number AS "phoneNumber",business_name AS "businessName",connected_at AS "connectedAt" FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId]);const cfg=await status();return {configured:cfg.configured,appId:cfg.appId,signupConfigId:cfg.signupConfigId,graphVersion:cfg.graphVersion,connected:!!rows[0],...(rows[0]||{})}; }
async function disconnect(tenantId) { await entitled(tenantId);await db.query('DELETE FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId]);return {connected:false}; }
async function linkedRecords(pool,phone) {
 if(!pool)return {};
 const digits=String(phone||'').replace(/\D/g,'');
 if(!digits)return {};
 try {
  const {rows}=await pool.query(`SELECT l.lead_id,COALESCE(c.contact_id,l.contact_id) AS contact_id,COALESCE(NULLIF(c.name,''),l.name) AS person_name
   FROM leads l LEFT JOIN contacts c ON c.contact_id=l.contact_id
   WHERE regexp_replace(COALESCE(l.phone,''),'[^0-9]','','g')=$1
      OR regexp_replace(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),''),'[^0-9]','','g')=$1
   ORDER BY l.updated_at DESC LIMIT 1`,[digits]);
  const row=rows[0];
  return row?{leadId:row.lead_id,contactId:row.contact_id||null,personName:row.person_name||''}:{};
 } catch { return {}; }
}
async function leadRecipients(tenantId,pool) {
 await entitled(tenantId);
 const {rows}=await pool.query(`SELECT l.lead_id AS "leadId",l.name AS "leadName",COALESCE(NULLIF(c.name,''),l.name) AS "personName",
   COALESCE(NULLIF(c.email,''),l.email,'') AS email,
   regexp_replace(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),l.phone,''),'[^0-9]','','g') AS phone
   FROM leads l LEFT JOIN contacts c ON c.contact_id=l.contact_id
   WHERE NULLIF(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),l.phone,''),'') IS NOT NULL
   ORDER BY l.name`);
 return rows.filter(row=>row.phone);
}
async function getMetaTemplates(tenantId) {
 await entitled(tenantId);
 const connection=(await db.query('SELECT waba_id,access_token_encrypted FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!connection)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const url=new URL(`https://graph.facebook.com/${cfg.graph_version}/${encodeURIComponent(connection.waba_id)}/message_templates`);
 url.searchParams.set('fields','id,name,status,language,category,components,rejected_reason');url.searchParams.set('limit','100');
 const response=await fetch(url,{headers:{Authorization:`Bearer ${open(connection.access_token_encrypted)}`}});
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error?.message||'Could not load WhatsApp message templates.'),{status:400});
 return result.data||[];
}
async function listTemplates(tenantId) {
 return (await getMetaTemplates(tenantId)).filter(template=>{
  if(template.status!=='APPROVED')return false;
  const components=template.components||[];
  if(!components.some(component=>component.type==='BODY'&&component.text))return false;
  return !components.some(component=>(component.type==='HEADER'&&(component.format!=='TEXT'||/\{\{\d+\}\}/.test(component.text||'')))||(component.type==='BUTTONS'&&(component.buttons||[]).some(button=>/\{\{\d+\}\}/.test(button.url||''))));
 }).map(template=>({name:template.name,language:template.language,category:template.category,components:template.components||[]}));
}
async function createManagedTemplate(tenantId,body) {
 await entitled(tenantId);
 const connection=(await db.query('SELECT waba_id,access_token_encrypted FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!connection)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const name=String(body.name||'').trim().toLowerCase(), language=String(body.language||'en_US').trim(), category=String(body.category||'UTILITY').toUpperCase(), text=String(body.body||'').trim();
 if(!/^[a-z0-9_]{1,512}$/.test(name)||!text||text.length>1024||!['UTILITY','MARKETING'].includes(category))throw Object.assign(new Error('Enter a valid template name, Utility or Marketing category, language, and body (up to 1024 characters).'),{status:400});
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const bodyComponent=templateBodyComponent(text);
 const response=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${encodeURIComponent(connection.waba_id)}/message_templates`,{method:'POST',headers:{Authorization:`Bearer ${open(connection.access_token_encrypted)}`,'Content-Type':'application/json'},body:JSON.stringify({name,language,category,components:[bodyComponent]})});
 const result=await response.json(); if(!response.ok)throw Object.assign(new Error(result.error?.message||'Meta could not create the template.'),{status:400});
 return {id:result.id,name,language,category,status:result.status||'PENDING',body:text};
}
async function updateManagedTemplate(tenantId,id,body) {
 await entitled(tenantId);
 const connection=(await db.query('SELECT access_token_encrypted FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!connection)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const text=String(body.body||'').trim(); if(!text||text.length>1024)throw Object.assign(new Error('Template body is required and must be 1024 characters or fewer.'),{status:400});
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const bodyComponent=templateBodyComponent(text);
 const response=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${encodeURIComponent(id)}`,{method:'POST',headers:{Authorization:`Bearer ${open(connection.access_token_encrypted)}`,'Content-Type':'application/json'},body:JSON.stringify({components:[bodyComponent]})});
 const result=await response.json(); if(!response.ok)throw Object.assign(new Error(result.error?.message||'Meta could not update the template.'),{status:400});
 return {id,status:result.status||'PENDING'};
}
async function deleteManagedTemplate(tenantId,name) {
 await entitled(tenantId);
 const connection=(await db.query('SELECT waba_id,access_token_encrypted FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!connection)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const url=new URL(`https://graph.facebook.com/${cfg.graph_version}/${encodeURIComponent(connection.waba_id)}/message_templates`);url.searchParams.set('name',name);
 const response=await fetch(url,{method:'DELETE',headers:{Authorization:`Bearer ${open(connection.access_token_encrypted)}`}});const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error?.message||'Meta could not delete the template.'),{status:400});return result;
}
async function send(tenantId,body,pool) {
 await entitled(tenantId);
 const row=(await db.query('SELECT * FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!row)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const leadId=String(body.leadId||'').trim();
 const text=String(body.text||'').trim();
 if(!leadId||!text||text.length>4096)throw Object.assign(new Error('Select a CRM lead with a phone number and enter a message.'),{status:400});
 const leadResult=await pool.query(`SELECT l.lead_id,COALESCE(c.contact_id,l.contact_id) AS contact_id,COALESCE(NULLIF(c.name,''),l.name) AS person_name,
   regexp_replace(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),l.phone,''),'[^0-9]','','g') AS phone
   FROM leads l LEFT JOIN contacts c ON c.contact_id=l.contact_id WHERE l.lead_id=$1`,[leadId]);
 const lead=leadResult.rows[0];
 if(!lead?.phone)throw Object.assign(new Error('The selected CRM lead does not have a phone number.'),{status:400});
 const windowCheck=await db.query("SELECT 1 FROM public.whatsapp_messages WHERE tenant_id=$1 AND lead_id=$2 AND phone_number_id=$3 AND direction='inbound' AND timestamp>NOW()-INTERVAL '24 hours' LIMIT 1",[tenantId,lead.lead_id,row.phone_number_id]);
 if(!windowCheck.rowCount)throw Object.assign(new Error('This lead has not messaged your WhatsApp number in the last 24 hours. Start with an approved message template.'),{status:400});
 const to=lead.phone;
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const response=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${row.phone_number_id}/messages`,{method:'POST',headers:{Authorization:`Bearer ${open(row.access_token_encrypted)}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{body:text}})});
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error?.message||'WhatsApp could not send this message.'),{status:400});
 const messageId=result.messages?.[0]?.id;
 await db.query(`INSERT INTO public.whatsapp_messages(tenant_id,message_id,phone_number_id,wa_id,direction,message_type,body,status,timestamp,contact_name,lead_id,contact_id) VALUES($1,$2,$3,$4,'outbound','text',$5,'sent',NOW(),$6,$7,$8) ON CONFLICT DO NOTHING`,[tenantId,messageId,row.phone_number_id,to,text,lead.person_name,lead.lead_id,lead.contact_id]);
 return {messageId,leadId:lead.lead_id,contactId:lead.contact_id};
}
async function sendDocument(tenantId,body,file,pool) {
 await entitled(tenantId);
 const row=(await db.query('SELECT * FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!row)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const leadId=String(body.leadId||'').trim(), filename=String(body.filename||'').trim(), caption=String(body.caption||'').trim();
 if(!leadId||!filename||!Buffer.isBuffer(file)||!file.length)throw Object.assign(new Error('Choose a file and a CRM lead.'),{status:400});
 if(file.length>100*1024*1024)throw Object.assign(new Error('WhatsApp documents must be 100 MB or smaller.'),{status:400});
 const ext=filename.split('.').pop().toLowerCase();
 const allowed={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',txt:'text/plain',csv:'text/csv',rtf:'application/rtf'};
 if(!allowed[ext])throw Object.assign(new Error('Choose a PDF, Word, Excel, PowerPoint, TXT, CSV, or RTF file.'),{status:400});
 const leadResult=await pool.query(`SELECT l.lead_id,COALESCE(c.contact_id,l.contact_id) AS contact_id,COALESCE(NULLIF(c.name,''),l.name) AS person_name,
   regexp_replace(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),l.phone,''),'[^0-9]','','g') AS phone
   FROM leads l LEFT JOIN contacts c ON c.contact_id=l.contact_id WHERE l.lead_id=$1`,[leadId]);
 const lead=leadResult.rows[0];
 if(!lead?.phone)throw Object.assign(new Error('The selected CRM lead does not have a phone number.'),{status:400});
 const windowCheck=await db.query("SELECT 1 FROM public.whatsapp_messages WHERE tenant_id=$1 AND lead_id=$2 AND phone_number_id=$3 AND direction='inbound' AND timestamp>NOW()-INTERVAL '24 hours' LIMIT 1",[tenantId,lead.lead_id,row.phone_number_id]);
 if(!windowCheck.rowCount)throw Object.assign(new Error('This lead has not messaged your WhatsApp number in the last 24 hours. Use an approved template to start the conversation.'),{status:400});
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const token=open(row.access_token_encrypted), form=new FormData();
 form.append('messaging_product','whatsapp');
 form.append('file',new Blob([file],{type:allowed[ext]}),filename);
 const mediaResponse=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${row.phone_number_id}/media`,{method:'POST',headers:{Authorization:`Bearer ${token}`},body:form});
 const media=await mediaResponse.json();
 if(!mediaResponse.ok||!media.id)throw Object.assign(new Error(media.error?.message||'WhatsApp could not upload this file.'),{status:400});
 const to=lead.phone, document={id:media.id,filename}; if(caption)document.caption=caption.slice(0,1024);
 const response=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${row.phone_number_id}/messages`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'document',document})});
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error?.message||'WhatsApp could not send this document.'),{status:400});
 const messageId=result.messages?.[0]?.id, storedBody=caption?`${filename}\n${caption}`:filename;
 await db.query(`INSERT INTO public.whatsapp_messages(tenant_id,message_id,phone_number_id,wa_id,direction,message_type,body,status,timestamp,contact_name,lead_id,contact_id) VALUES($1,$2,$3,$4,'outbound','document',$5,'sent',NOW(),$6,$7,$8) ON CONFLICT DO NOTHING`,[tenantId,messageId,row.phone_number_id,to,storedBody,lead.person_name,lead.lead_id,lead.contact_id]);
 return {messageId,leadId:lead.lead_id,contactId:lead.contact_id,filename};
}
async function sendTemplate(tenantId,body,pool,userId) {
 await entitled(tenantId);
 if(body.optInConfirmed!==true)throw Object.assign(new Error('Confirm that this lead agreed to receive WhatsApp messages before sending.'),{status:400});
 const connection=(await db.query('SELECT * FROM public.whatsapp_connections WHERE tenant_id=$1',[tenantId])).rows[0];
 if(!connection)throw Object.assign(new Error('Connect a WhatsApp Business number first.'),{status:400});
 const leadId=String(body.leadId||'').trim(),templateName=String(body.templateName||'').trim(),language=String(body.language||'').trim();
 const parameters=Array.isArray(body.parameters)?body.parameters.map(value=>String(value||'').trim()):[];
 if(!leadId||!templateName||!language)throw Object.assign(new Error('Choose a lead and an approved message template.'),{status:400});
 const leadResult=await pool.query(`SELECT l.lead_id,COALESCE(c.contact_id,l.contact_id) AS contact_id,COALESCE(NULLIF(c.name,''),l.name) AS person_name,
   regexp_replace(COALESCE(NULLIF(c.phone,''),NULLIF(c.mobile,''),l.phone,''),'[^0-9]','','g') AS phone
   FROM leads l LEFT JOIN contacts c ON c.contact_id=l.contact_id WHERE l.lead_id=$1`,[leadId]);
 const lead=leadResult.rows[0];
 if(!lead?.phone)throw Object.assign(new Error('The selected CRM lead does not have a phone number.'),{status:400});
 const template=(await listTemplates(tenantId)).find(item=>item.name===templateName&&item.language===language);
 if(!template)throw Object.assign(new Error('That template is no longer approved. Refresh the template list and choose an approved template.'),{status:400});
 const bodyComponent=template.components.find(component=>component.type==='BODY');
 const bodyText=bodyComponent?.text||'';
 const variableNumbers=[...bodyText.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1]));
 const required=Math.max(0,...variableNumbers);
 if(template.components.some(component=>component.type!=='BODY'&&/\{\{\d+\}\}/.test(component.text||'')))throw Object.assign(new Error('This template has header or button variables; choose a template with body variables only.'),{status:400});
 if(parameters.length!==required||parameters.some(value=>!value))throw Object.assign(new Error(`Enter all ${required} template value${required===1?'':'s'} before sending.`),{status:400});
 const rendered=bodyText.replace(/\{\{(\d+)\}\}/g,(_,n)=>parameters[Number(n)-1]||'');
 const templatePayload={name:template.name,language:{code:template.language}};
 if(required)templatePayload.components=[{type:'body',parameters:parameters.map(value=>({type:'text',text:value}))}];
 const cfg=(await db.query('SELECT graph_version FROM public.whatsapp_app_config WHERE id=true')).rows[0];
 const response=await fetch(`https://graph.facebook.com/${cfg.graph_version}/${connection.phone_number_id}/messages`,{method:'POST',headers:{Authorization:`Bearer ${open(connection.access_token_encrypted)}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:lead.phone,type:'template',template:templatePayload})});
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error?.message||'WhatsApp could not send this template.'),{status:400});
 const messageId=result.messages?.[0]?.id;
 await db.query(`INSERT INTO public.whatsapp_messages(tenant_id,message_id,phone_number_id,wa_id,direction,message_type,body,status,timestamp,contact_name,lead_id,contact_id,opt_in_confirmed_at,opt_in_confirmed_by) VALUES($1,$2,$3,$4,'outbound','template',$5,'sent',NOW(),$6,$7,$8,NOW(),$9) ON CONFLICT DO NOTHING`,[tenantId,messageId,connection.phone_number_id,lead.phone,rendered||`Template: ${template.name}`,lead.person_name,lead.lead_id,lead.contact_id,userId||null]);
 return {messageId,leadId:lead.lead_id,contactId:lead.contact_id,accepted:true};
}
async function inbox(tenantId) { await entitled(tenantId);const {rows}=await db.query(`SELECT m.*,c.display_phone_number AS business_phone FROM public.whatsapp_messages m JOIN public.whatsapp_connections c ON c.tenant_id=m.tenant_id AND c.phone_number_id=m.phone_number_id WHERE m.tenant_id=$1 AND m.lead_id IS NOT NULL ORDER BY m.timestamp DESC LIMIT 1000`,[tenantId]);return rows; }
async function webhook(payload) {
 await ensureSchema();
 for(const entry of payload.entry||[]) for(const change of entry.changes||[]) {
  if(!['messages','smb_message_echoes'].includes(change.field)) continue;
  const v=change.value||{};
  const phoneId=String(v.metadata?.phone_number_id||'');
  if(!phoneId) continue;
  const conn=(await db.query('SELECT tenant_id FROM public.whatsapp_connections WHERE phone_number_id=$1',[phoneId])).rows[0];
  if(!conn) continue;
  let pool=null;
  try { const meta=await resolveById(conn.tenant_id); pool=getTenantPool(conn.tenant_id,meta); }
  catch(error) { console.error('[whatsapp] Could not resolve workspace for message linking:',error.message); }
  if(change.field==='messages') {
   for(const m of v.messages||[]) {
    const linked=await linkedRecords(pool,m.from);
    if(!linked.leadId) continue;
    await db.query(`INSERT INTO public.whatsapp_messages(tenant_id,message_id,phone_number_id,wa_id,direction,message_type,body,status,timestamp,contact_name,lead_id,contact_id) VALUES($1,$2,$3,$4,'inbound',$5,$6,'received',to_timestamp($7),$8,$9,$10) ON CONFLICT DO NOTHING`,[conn.tenant_id,m.id,phoneId,m.from,m.type,m.text?.body||m.caption||'',Number(m.timestamp)||Date.now()/1000,linked.personName,linked.leadId,linked.contactId]);
   }
   for(const s of v.statuses||[]) await db.query('UPDATE public.whatsapp_messages SET status=$3,error_details=$4::jsonb WHERE tenant_id=$1 AND message_id=$2',[conn.tenant_id,s.id,s.status,s.errors?.length?JSON.stringify(s.errors):null]);
  }
  if(change.field==='smb_message_echoes') {
   for(const m of v.message_echoes||[]) {
    const recipient=String(m.to||'').replace(/\D/g,'');
    const linked=await linkedRecords(pool,recipient);
    if(!linked.leadId) continue;
    await db.query(`INSERT INTO public.whatsapp_messages(tenant_id,message_id,phone_number_id,wa_id,direction,message_type,body,status,timestamp,contact_name,lead_id,contact_id) VALUES($1,$2,$3,$4,'outbound',$5,$6,'sent',to_timestamp($7),$8,$9,$10) ON CONFLICT DO NOTHING`,[conn.tenant_id,m.id,phoneId,recipient,m.type||'text',m.text?.body||m.caption||'',Number(m.timestamp)||Date.now()/1000,linked.personName,linked.leadId,linked.contactId]);
   }
  }
 }
}
async function verifyWebhook(mode,token,challenge) { await ensureSchema();const expected=process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN||'';const provided=Buffer.from(String(token||'')),configured=Buffer.from(expected);if(mode==='subscribe'&&expected&&provided.length===configured.length&&crypto.timingSafeEqual(provided,configured))return challenge;return null; }
async function verifySignature(rawBody,signature) { await ensureSchema();const c=(await db.query('SELECT app_secret_encrypted FROM public.whatsapp_app_config WHERE id=true')).rows[0];if(!c||!rawBody||!signature)return false;const expected=`sha256=${crypto.createHmac('sha256',open(c.app_secret_encrypted)).update(rawBody).digest('hex')}`;const a=Buffer.from(expected),b=Buffer.from(String(signature));return a.length===b.length&&crypto.timingSafeEqual(a,b); }
module.exports={CODE,status,saveConfig,callbackUri,tenants,enableTenant,connect,connection,disconnect,leadRecipients,listTemplates,getMetaTemplates,createManagedTemplate,updateManagedTemplate,deleteManagedTemplate,send,sendDocument,sendTemplate,inbox,webhook,verifyWebhook,verifySignature};
