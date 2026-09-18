const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { query, tenantQuery } = require('../config/db');
const { signAccess, signRefresh, verify } = require('../utils/jwt');
const { asyncHandler, ok, created } = require('../utils/http');

const router = express.Router();
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8) });
const registerSchema = z.object({ companyName:z.string().min(2), slug:z.string().min(2).regex(/^[a-z0-9-]+$/), adminName:z.string().min(2), email:z.string().email(), password:z.string().min(8), industryType:z.string().optional(), planCode:z.string().default('starter') });

router.post('/login', asyncHandler(async (req,res)=>{
  const body=loginSchema.parse(req.body);
  const p=await query(`SELECT id,name,email,password_hash,status FROM crm.platform_users WHERE lower(email)=lower($1)`,[body.email]);
  if(p.rowCount){ if(p.rows[0].status!=='active'||!(await bcrypt.compare(body.password,p.rows[0].password_hash))) return res.status(401).json({success:false,error:{code:'INVALID_CREDENTIALS',message:'Invalid credentials'}}); const a={sub:p.rows[0].id,type:'platform'}; return ok(res,{accessToken:signAccess(a),refreshToken:signRefresh(a),panel:'super_admin',user:{id:p.rows[0].id,name:p.rows[0].name,email:p.rows[0].email}}); }
  const r=await query(`SELECT u.*,r.code role_code,r.name role_name,r.hierarchy_level,r.is_client_admin,t.name tenant_name,t.slug tenant_slug,t.status tenant_status FROM crm.users u JOIN crm.roles r ON r.id=u.role_id AND r.tenant_id=u.tenant_id JOIN crm.tenants t ON t.id=u.tenant_id WHERE lower(u.email)=lower($1) LIMIT 1`,[body.email]);
  if(!r.rowCount||r.rows[0].status!=='active'||r.rows[0].tenant_status!=='active'||!(await bcrypt.compare(body.password,r.rows[0].password_hash||''))) return res.status(401).json({success:false,error:{code:'INVALID_CREDENTIALS',message:'Invalid credentials'}});
  const u=r.rows[0]; const panel=u.is_client_admin?'client_admin':(u.role_code==='employee'?'employee':'manager');
  await tenantQuery({tenantId:u.tenant_id,userId:u.id},`UPDATE crm.users SET last_login_at=now() WHERE id=$1 AND tenant_id=$2`,[u.id,u.tenant_id]);
  const a={sub:u.id,type:'tenant',tenantId:u.tenant_id,roleId:u.role_id};
  return ok(res,{accessToken:signAccess(a),refreshToken:signRefresh(a),panel,user:{id:u.id,name:u.name,email:u.email,role:{id:u.role_id,code:u.role_code,name:u.role_name}} ,tenant:{id:u.tenant_id,name:u.tenant_name,slug:u.tenant_slug}});
}));

router.post('/refresh', asyncHandler(async(req,res)=>{ const payload=verify(req.body.refreshToken||''); if(payload.tokenType!=='refresh') throw Object.assign(new Error('Invalid refresh token'),{status:401}); const clean={sub:payload.sub,type:payload.type,tenantId:payload.tenantId,roleId:payload.roleId}; ok(res,{accessToken:signAccess(clean),refreshToken:signRefresh(clean)}); }));

router.post('/register', asyncHandler(async(req,res)=>{
 const b=registerSchema.parse(req.body); const hash=await bcrypt.hash(b.password,12); const client=await require('../config/db').pool.connect();
 try { await client.query('BEGIN'); const plan=await client.query(`SELECT id FROM crm.plans WHERE code=$1 AND is_active=true`,[b.planCode]); if(!plan.rowCount) throw Object.assign(new Error('Plan not found'),{status:400}); const t=await client.query(`INSERT INTO crm.tenants(name,slug,industry_type) VALUES($1,$2,$3) RETURNING id,name,slug`,[b.companyName,b.slug,b.industryType||null]); const tenant=t.rows[0]; const role=await client.query(`INSERT INTO crm.roles(tenant_id,name,code,hierarchy_level,is_system,is_client_admin) VALUES($1,'Client Admin','client_admin',0,true,true) RETURNING id`,[tenant.id]); const u=await client.query(`INSERT INTO crm.users(tenant_id,role_id,name,email,password_hash,status,email_verified_at) VALUES($1,$2,$3,$4,$5,'active',now()) RETURNING id,name,email`,[tenant.id,role.rows[0].id,b.adminName,b.email,hash]); await client.query(`INSERT INTO crm.subscriptions(tenant_id,plan_id,status,starts_at) VALUES($1,$2,'active',now())`,[tenant.id,plan.rows[0].id]); await client.query(`INSERT INTO crm.tenant_features(tenant_id,feature_code,enabled) VALUES($1,'core',true) ON CONFLICT(tenant_id,feature_code) DO NOTHING`,[tenant.id]);
 const permRows=await client.query(`SELECT id,code FROM crm.permissions WHERE is_system=true`);
 for (const roleSpec of [{name:'Manager',code:'manager',level:1},{name:'Employee',code:'employee',level:0}]) {
   const rr=await client.query(`INSERT INTO crm.roles(tenant_id,name,code,hierarchy_level,is_system,is_client_admin) VALUES($1,$2,$3,$4,true,false) RETURNING id`,[tenant.id,roleSpec.name,roleSpec.code,roleSpec.level]);
   for (const p of permRows.rows) await client.query(`INSERT INTO crm.role_permissions(role_id,permission_id,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[rr.rows[0].id,p.id,roleSpec.code==='manager'?'team':'own']);
 }
 for (const p of permRows.rows) await client.query(`INSERT INTO crm.role_permissions(role_id,permission_id,scope) VALUES($1,$2,'all') ON CONFLICT DO NOTHING`,[role.rows[0].id,p.id]); await client.query('COMMIT'); const a={sub:u.rows[0].id,type:'tenant',tenantId:tenant.id,roleId:role.rows[0].id}; created(res,{accessToken:signAccess(a),refreshToken:signRefresh(a),panel:'client_admin',tenant,user:u.rows[0]}); } catch(e){await client.query('ROLLBACK').catch(()=>{}); if(e.code==='23505') e=Object.assign(new Error('Company slug or email already exists'),{status:409}); throw e;} finally{client.release();}
}));
module.exports=router;
