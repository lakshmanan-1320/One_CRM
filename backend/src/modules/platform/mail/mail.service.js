const crypto = require('crypto');
const db = require('../../../infrastructure/masterDb');
const PROVIDERS = {
  gmail: { name: 'Gmail', callback: 'gmail', clientEnv: 'GMAIL_CLIENT_ID', secretEnv: 'GMAIL_CLIENT_SECRET', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scopes: ['openid','email','https://www.googleapis.com/auth/gmail.modify','https://www.googleapis.com/auth/gmail.send'] },
  zoho_mail: { name: 'Zoho Mail', callback: 'zoho-mail', clientEnv: 'ZOHO_MAIL_CLIENT_ID', secretEnv: 'ZOHO_MAIL_CLIENT_SECRET', auth: `${process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com'}/oauth/v2/auth`, token: `${process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com'}/oauth/v2/token`, scopes: ['AaaServer.profile.READ','ZohoMail.accounts.READ','ZohoMail.messages.READ','ZohoMail.messages.CREATE'] },
  outlook_mail: { name: 'Outlook Mail', callback: 'outlook-mail', clientEnv: 'OUTLOOK_MAIL_CLIENT_ID', secretEnv: 'OUTLOOK_MAIL_CLIENT_SECRET', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scopes: ['openid','profile','email','offline_access','User.Read','Mail.ReadWrite','Mail.Send'] },
};
const CODES = { gmail:'comm_mail_gmail', zoho_mail:'comm_mail_zoho', outlook_mail:'comm_mail_outlook' };
const ZOHO_ACCOUNTS_SERVERS = ['https://accounts.zoho.com','https://accounts.zoho.in','https://accounts.zoho.eu','https://accounts.zoho.com.au','https://accounts.zoho.jp','https://accounts.zoho.com.cn','https://accounts.zohocloud.ca','https://accounts.zoho.sa','https://accounts.zoho.uk'];
let schemaReady;
async function ensureSchema() {
 if(!schemaReady){schemaReady=(async()=>{
  await db.query(`CREATE TABLE IF NOT EXISTS public.mail_provider_app_configs (
   provider TEXT PRIMARY KEY CHECK (provider IN ('gmail','zoho_mail','outlook_mail')),
   client_id TEXT NOT NULL, client_secret_encrypted TEXT NOT NULL,
   updated_by UUID REFERENCES public.platform_users(platform_user_id) ON DELETE SET NULL,
   accounts_server TEXT,
   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.query('ALTER TABLE public.mail_provider_app_configs ADD COLUMN IF NOT EXISTS accounts_server TEXT');
  await db.query(`CREATE TABLE IF NOT EXISTS public.mail_provider_oauth_states (
   state_hash CHAR(64) PRIMARY KEY,
   provider TEXT NOT NULL CHECK (provider IN ('gmail','zoho_mail','outlook_mail')),
   tenant_id UUID REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
   expires_at TIMESTAMPTZ NOT NULL)`);
  await db.query('ALTER TABLE public.mail_provider_oauth_states ADD COLUMN IF NOT EXISTS return_origin TEXT');
  await db.query(`CREATE TABLE IF NOT EXISTS public.mail_provider_connections (
   provider TEXT NOT NULL CHECK (provider IN ('gmail','zoho_mail','outlook_mail')),
   tenant_id UUID NOT NULL REFERENCES public.tenants(tenant_id) ON DELETE CASCADE,
   email TEXT, access_token_encrypted TEXT NOT NULL, refresh_token_encrypted TEXT NOT NULL,
   token_expires_at TIMESTAMPTZ NOT NULL, connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
   PRIMARY KEY (provider,tenant_id))`);
  await db.query(`INSERT INTO public.module_definitions (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
   SELECT gen_random_uuid(),'Mail','comm_mail','Gmail, Zoho Mail and Outlook Mail integrations','core','COMMON',false,true,id,6,'{"industries":["all"]}'::jsonb
   FROM public.module_definitions WHERE code='communication'
   ON CONFLICT(code) DO UPDATE SET active=true,parent_id=EXCLUDED.parent_id,updated_at=NOW()`);
  await db.query(`INSERT INTO public.module_definitions (id,name,code,description,module_type,category_code,is_core,active,parent_id,sort_order,configuration)
   SELECT gen_random_uuid(),p.name,p.code,p.description,'core','COMMON',false,true,m.id,p.sort_order,'{"industries":["all"]}'::jsonb
   FROM public.module_definitions m CROSS JOIN (VALUES
    ('Gmail','comm_mail_gmail','Gmail OAuth integration',1),
    ('Zoho Mail','comm_mail_zoho','Zoho Mail OAuth integration',2),
    ('Outlook Mail','comm_mail_outlook','Outlook Mail OAuth integration',3)
   ) p(name,code,description,sort_order) WHERE m.code='comm_mail'
   ON CONFLICT(code) DO UPDATE SET active=true,parent_id=EXCLUDED.parent_id,sort_order=EXCLUDED.sort_order,updated_at=NOW()`);
 })().catch(error=>{schemaReady=null;throw error;});}
 await schemaReady;
}
function providerOf(value) { if (!PROVIDERS[value]) { const e=new Error('Mail provider is not supported.'); e.status=404; throw e; } return value; }
function zohoAccountsServer(value) { const fallback=process.env.ZOHO_ACCOUNTS_URL||'https://accounts.zoho.com'; return ZOHO_ACCOUNTS_SERVERS.includes(String(value||''))?String(value):ZOHO_ACCOUNTS_SERVERS.includes(fallback)?fallback:'https://accounts.zoho.com'; }
function key() { const raw=process.env.INTEGRATION_ENCRYPTION_KEY||''; const bytes=/^[a-f\d]{64}$/i.test(raw)?Buffer.from(raw,'hex'):Buffer.from(raw,'base64'); if(bytes.length!==32){const e=new Error('INTEGRATION_ENCRYPTION_KEY must be configured.');e.status=503;throw e;} return bytes; }
function seal(value) { const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',key(),iv), data=Buffer.concat([c.update(String(value),'utf8'),c.final()]); return ['v1',iv.toString('base64'),c.getAuthTag().toString('base64'),data.toString('base64')].join('.'); }
function open(value) { const [,iv,tag,data]=String(value).split('.'),d=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64')); d.setAuthTag(Buffer.from(tag,'base64')); return Buffer.concat([d.update(Buffer.from(data,'base64')),d.final()]).toString(); }
function callbackUri(p) { const base=(process.env.PUBLIC_API_URL||`http://localhost:${process.env.PORT||5000}`).replace(/\/$/,''); return `${base}/api/platform/mail/${p}/callback`; }
async function status(value) { await ensureSchema(); const p=providerOf(value), d=PROVIDERS[p]; const {rows}=await db.query('SELECT client_id,client_secret_encrypted,accounts_server FROM public.mail_provider_app_configs WHERE provider=$1',[p]); const r=rows[0]; return {key:p,name:d.name,configured:Boolean((r?.client_id||process.env[d.clientEnv])&&(r?.client_secret_encrypted||process.env[d.secretEnv])),clientId:r?.client_id||process.env[d.clientEnv]||'',secretConfigured:Boolean(r?.client_secret_encrypted||process.env[d.secretEnv]),accountsServer:p==='zoho_mail'?zohoAccountsServer(r?.accounts_server):null,redirectUri:callbackUri(p)}; }
async function saveConfig(p,id,secret,userId,accountsServer) { await ensureSchema();p=providerOf(p); const before=await db.query('SELECT client_id,client_secret_encrypted,accounts_server FROM public.mail_provider_app_configs WHERE provider=$1',[p]); const old=before.rows[0]; id=String(id||'').trim()||old?.client_id||process.env[PROVIDERS[p].clientEnv]||''; secret=String(secret||'').trim(); const encrypted=secret?seal(secret):old?.client_secret_encrypted||(process.env[PROVIDERS[p].secretEnv]?seal(process.env[PROVIDERS[p].secretEnv]):null); if(!id||!encrypted){const e=new Error(`Enter the ${PROVIDERS[p].name} Client ID and Client Secret.`);e.status=400;throw e;} const region=p==='zoho_mail'?zohoAccountsServer(accountsServer||old?.accounts_server):null; await db.query(`INSERT INTO public.mail_provider_app_configs AS config(provider,client_id,client_secret_encrypted,updated_by,accounts_server) VALUES($1,$2,$3,$4,$5) ON CONFLICT(provider) DO UPDATE SET client_id=EXCLUDED.client_id,client_secret_encrypted=EXCLUDED.client_secret_encrypted,updated_by=EXCLUDED.updated_by,accounts_server=COALESCE(EXCLUDED.accounts_server,config.accounts_server),updated_at=NOW()`,[p,id,encrypted,userId,region]); return status(p); }
async function entitled(tenant,p) { await ensureSchema(); const {rows}=await db.query(`SELECT md.code FROM public.module_definitions md JOIN public.tenant_features tf ON (tf.module_id=md.id OR tf.feature_code=md.code) WHERE tf.tenant_id=$1 AND tf.enabled=true AND md.active=true`,[tenant]); const enabled=new Set(rows.map(r=>r.code)); if(!enabled.has('comm_mail')||!enabled.has(CODES[p])){const e=new Error('This mail provider is not enabled for your workspace. Contact your administrator.');e.status=403;throw e;} }
async function connect(p,tenant,requestedOrigin='') { p=providerOf(p); await entitled(tenant,p); const d=PROVIDERS[p],s=await status(p); if(!s.configured){const e=new Error(`${d.name} has not been configured by your Super Admin.`);e.status=400;throw e;} let returnOrigin=null;try{const origin=new URL(requestedOrigin);const {rows}=await db.query("SELECT domain FROM public.tenant_domains WHERE tenant_id=$1 AND domain_status='active'",[tenant]);const hosts=new Set(rows.map(r=>String(r.domain||'').trim().toLowerCase()));const configured=process.env.FRONTEND_APP_URL||process.env.FRONTEND_URL;if(configured)hosts.add(new URL(configured).hostname.toLowerCase());if(['https:','http:'].includes(origin.protocol)&&hosts.has(origin.hostname.toLowerCase()))returnOrigin=origin.origin;}catch{/* Use the registered tenant domain when Origin is unavailable or unrecognized. */} const state=crypto.randomBytes(32).toString('hex'),hash=crypto.createHash('sha256').update(state).digest('hex'); await db.query('DELETE FROM public.mail_provider_oauth_states WHERE expires_at<NOW()'); await db.query('INSERT INTO public.mail_provider_oauth_states(state_hash,provider,tenant_id,expires_at,return_origin) VALUES($1,$2,$3,NOW()+INTERVAL \'10 minutes\',$4)',[hash,p,tenant,returnOrigin]); const url=new URL(p==='zoho_mail'?`${s.accountsServer}/oauth/v2/auth`:d.auth); url.searchParams.set('response_type','code');url.searchParams.set('client_id',s.clientId);url.searchParams.set('redirect_uri',callbackUri(p));url.searchParams.set('scope',d.scopes.join(p==='zoho_mail'?',':' '));url.searchParams.set('state',state); if(p==='gmail'){url.searchParams.set('access_type','offline');url.searchParams.set('prompt','consent');} if(p==='zoho_mail'){url.searchParams.set('access_type','offline');url.searchParams.set('prompt','consent');} if(p==='outlook_mail')url.searchParams.set('response_mode','query'); return url.toString(); }
async function finish(p, state, code, oauthError, callbackAccountsServer) {
 await ensureSchema();
 p=providerOf(p);
 if(!state) throw new Error('OAuth state is missing or expired.');
 const hash=crypto.createHash('sha256').update(String(state)).digest('hex');
 const {rows}=await db.query('DELETE FROM public.mail_provider_oauth_states WHERE provider=$1 AND state_hash=$2 AND expires_at>NOW() RETURNING tenant_id,return_origin',[p,hash]);
 if(!rows.length) throw new Error('OAuth state is invalid or expired. Start Connect again.');
 const tenant=rows[0].tenant_id,returnOrigin=rows[0].return_origin;
 if(oauthError) return {tenant,returnOrigin,error:'Provider authorization was cancelled or denied.'};
 if(!code) throw new Error('Provider did not return an authorization code.');

 const d=PROVIDERS[p],s=await status(p);
 const app=(await db.query('SELECT client_secret_encrypted,accounts_server FROM public.mail_provider_app_configs WHERE provider=$1',[p])).rows[0];
 const clientSecret=app?.client_secret_encrypted?open(app.client_secret_encrypted):process.env[d.secretEnv];
 const zohoServer=p==='zoho_mail'?zohoAccountsServer(callbackAccountsServer||app?.accounts_server):null;
 const tokenUrl=p==='zoho_mail'?`${zohoServer}/oauth/v2/token`:d.token;
 const response=await fetch(tokenUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:s.clientId,client_secret:clientSecret,redirect_uri:callbackUri(p)})});
 const token=await response.json();
 if(!response.ok||!token.access_token){
  if(p==='zoho_mail'&&['invalid_client','invalid_client_secret'].includes(String(token.error||'').toLowerCase())){
   const error=new Error(`Zoho Mail rejected the Client ID/Secret at ${new URL(zohoServer).host}. Confirm the credentials belong to the same Zoho API Console app and data center; Multi-DC apps may use a different Client Secret per region.`);
   error.status=401;error.code='ZOHO_MAIL_INVALID_CLIENT';throw error;
  }
  throw new Error(token.error_description||token.error||`${d.name} token exchange failed.`);
 }
 if(!token.refresh_token) throw new Error(`${d.name} did not return a refresh token. Reconnect and approve offline access.`);

 let email='';
 if(p==='gmail'){
  const r=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${token.access_token}`}});email=(await r.json()).email||'';
 }else if(p==='outlook_mail'){
  const r=await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName',{headers:{Authorization:`Bearer ${token.access_token}`}}),u=await r.json();email=u.mail||u.userPrincipalName||'';
 }else{
  const r=await fetch(`${zohoServer}/oauth/user/info`,{headers:{Authorization:`Zoho-oauthtoken ${token.access_token}`}}),u=await r.json();email=u.Email||u.email||'';
 }
 await db.query(`INSERT INTO public.mail_provider_connections(provider,tenant_id,email,access_token_encrypted,refresh_token_encrypted,token_expires_at)
  VALUES($1,$2,$3,$4,$5,NOW()+($6::text||' seconds')::interval)
  ON CONFLICT(provider,tenant_id) DO UPDATE SET email=EXCLUDED.email,access_token_encrypted=EXCLUDED.access_token_encrypted,
  refresh_token_encrypted=EXCLUDED.refresh_token_encrypted,token_expires_at=EXCLUDED.token_expires_at,connected_at=NOW()`,
 [p,tenant,email,seal(token.access_token),seal(token.refresh_token),Number(token.expires_in||3600)]);
 return {tenant,returnOrigin,connected:true};
}
async function tenantStatus(p,tenant) { await ensureSchema(); const s=await status(p),r=await db.query('SELECT email,connected_at FROM public.mail_provider_connections WHERE provider=$1 AND tenant_id=$2',[p,tenant]);return{...s,connected:Boolean(r.rowCount),accountEmail:r.rows[0]?.email||null,connectedAt:r.rows[0]?.connected_at||null}; }
async function disconnect(p,tenant) { await entitled(tenant,p);await db.query('DELETE FROM public.mail_provider_connections WHERE provider=$1 AND tenant_id=$2',[p,tenant]); }
module.exports={PROVIDERS,CODES,providerOf,status,saveConfig,entitled,connect,finish,tenantStatus,disconnect,callbackUri};
