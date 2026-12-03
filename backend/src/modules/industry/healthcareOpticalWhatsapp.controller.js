const { ok } = require('../../common/utils/http');
const whatsapp = require('../platform/whatsapp/whatsapp.service');
const opticalWhatsapp = require('./healthcareAppointmentWhatsapp');

const FIELDS = new Set(['patient_name','order_number','lens_type','order_date','expected_ready_date','optical_store']);

async function getConfig(req,res,next){
  try{const {rows}=await req.tenantPool.query(`SELECT event_key,template_name,template_language,variable_mapping,is_active FROM healthcare_whatsapp_reminder_configs WHERE event_key='optical_order_ready'`);return ok(res,rows[0]||null);}catch(error){return next(error);}
}

async function saveConfig(req,res,next){
  try{
    const body=req.body||{},templateName=String(body.templateName||'').trim(),language=String(body.language||'').trim(),mapping=body.variableMapping;
    if(!templateName||!language||!mapping||typeof mapping!=='object'||Array.isArray(mapping)||Object.entries(mapping).some(([key,value])=>!/^[a-zA-Z0-9_]+$/.test(key)||!FIELDS.has(value)))return res.status(400).json({success:false,error:{code:'INVALID_OPTICAL_WHATSAPP_CONFIG',message:'Choose an approved template and map every variable to an optical order field.'}});
    const template=(await whatsapp.listTemplates(req.tenantId)).find(item=>item.name===templateName&&item.language===language);
    if(!template)return res.status(400).json({success:false,error:{code:'OPTICAL_TEMPLATE_NOT_APPROVED',message:'That WhatsApp template is not approved. Refresh and select an approved template.'}});
    const text=template.components.find(component=>component.type==='BODY')?.text||'';
    const tokens=[...new Set([...text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map(match=>match[1]))];
    const numbered=tokens.every(token=>/^\d+$/.test(token));
    if(!tokens.length||(!numbered&&tokens.some(token=>/^\d+$/.test(token)))||(numbered&&tokens.some((token,index)=>Number(token)!==index+1))||Object.keys(mapping).length!==tokens.length||tokens.some(token=>!mapping[token]))return res.status(400).json({success:false,error:{code:'OPTICAL_TEMPLATE_MAPPING_MISMATCH',message:'Map every numbered or named body variable. Header and button variables are not supported for this alert.'}});
    const {rows}=await req.tenantPool.query(`INSERT INTO healthcare_whatsapp_reminder_configs(event_key,template_name,template_language,variable_mapping,reminder_hours,is_active,updated_by,updated_at)
      VALUES('optical_order_ready',$1,$2,$3::jsonb,ARRAY[24,2],true,$4,NOW())
      ON CONFLICT(event_key) DO UPDATE SET template_name=EXCLUDED.template_name,template_language=EXCLUDED.template_language,variable_mapping=EXCLUDED.variable_mapping,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=NOW()
      RETURNING event_key,template_name,template_language,variable_mapping,is_active`,[templateName,language,JSON.stringify(mapping),req.auth?.userId||null]);
    const {rows:records}=await req.tenantPool.query(`SELECT record_id FROM healthcare_ophthalmology_records WHERE feature_code='hc_ophthalmology_optical_prescription' AND status='ready' AND is_active=true`);
    for(const record of records)await opticalWhatsapp.scheduleForOpticalReady(req.tenantPool,record.record_id);
    return ok(res,rows[0]);
  }catch(error){return next(error);}
}
module.exports={getConfig,saveConfig};
