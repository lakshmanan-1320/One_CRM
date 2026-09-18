const express=require('express'); const {tenantQuery,query}=require('../config/db'); const {auth}=require('../middleware/auth'); const {asyncHandler,ok}=require('../utils/http'); const {visibleOwnerSql}=require('../middleware/permissions');
const router=express.Router();
router.get('/',auth,asyncHandler(async(req,res)=>{
 if(req.auth.type==='platform'){
  const [t,u,l,d,s]=await Promise.all([
   query(`SELECT count(*)::int total,count(*) FILTER(WHERE status='active')::int active,count(*) FILTER(WHERE status='suspended')::int suspended FROM crm.tenants`),
   query(`SELECT count(*)::int total FROM crm.users`), query(`SELECT count(*)::int total FROM crm.leads`), query(`SELECT count(*)::int total FROM crm.deals`), query(`SELECT count(*)::int total FROM crm.subscriptions WHERE status='active'`)
  ]); return ok(res,{panel:'super_admin',widgets:{clients:t.rows[0],users:u.rows[0].total,leads:l.rows[0].total,deals:d.rows[0].total,activeSubscriptions:s.rows[0].total}});
 }
 const q=await tenantQuery(req.auth,`SELECT (SELECT count(*) FROM crm.leads WHERE tenant_id=$1)::int total_leads,(SELECT count(*) FROM crm.deals WHERE tenant_id=$1 AND status='open')::int open_deals,(SELECT count(*) FROM crm.tasks WHERE tenant_id=$1 AND status IN ('open','in_progress') AND (assigned_to=$2 OR created_by=$2))::int open_tasks,(SELECT count(*) FROM crm.calls WHERE tenant_id=$1 AND user_id=$2 AND date(created_at)=current_date)::int calls_today,(SELECT count(*) FROM crm.meetings m WHERE tenant_id=$1 AND date(m.start_at)=current_date AND EXISTS(SELECT 1 FROM crm.meeting_attendees ma WHERE ma.meeting_id=m.id AND ma.user_id=$2))::int meetings_today`,[req.auth.tenantId,req.auth.userId]);
 let team=null; if(req.auth.panel==='manager'||req.auth.panel==='client_admin'){ team=(await tenantQuery(req.auth,`WITH RECURSIVE team AS (SELECT id,name FROM crm.users WHERE id=$2 AND tenant_id=$1 UNION ALL SELECT u.id,u.name FROM crm.users u JOIN team t ON u.reports_to_user_id=t.id WHERE u.tenant_id=$1) SELECT count(*)::int members FROM team`,[req.auth.tenantId,req.auth.userId])).rows[0]; }
 ok(res,{panel:req.auth.panel,widgets:q.rows[0],team});
}));
module.exports=router;
