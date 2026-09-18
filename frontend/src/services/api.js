const BASE=import.meta.env.VITE_API_URL||'http://localhost:5000/api';
async function request(path,options={}){const token=localStorage.getItem('crm_access_token');const res=await fetch(BASE+path,{headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...options});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data?.error?.message||'Request failed');return data?.data??data}
export const api={
 async login(body){const d=await request('/auth/login',{method:'POST',body:JSON.stringify(body)});localStorage.setItem('crm_access_token',d.accessToken);return d},
 panel:()=>request('/panel/me'), dashboard:()=>request('/dashboard'),
 async list(type){const map={leads:'/crm/leads',contacts:'/crm/contacts',accounts:'/crm/accounts',deals:'/crm/deals',team:'/users',clients:'/platform/clients',billing:'/platform/plans',modules:'/platform/modules',activities:'/crm/activities'};if(!map[type])return[];return request(map[type])}
};
