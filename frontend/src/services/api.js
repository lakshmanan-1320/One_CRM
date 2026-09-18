const BASE=import.meta.env.VITE_API_URL||'http://localhost:5000/api';
async function request(path,options={}){
  const token=localStorage.getItem('crm_access_token');
  const res=await fetch(BASE+path,{headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...options});
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    if(res.status===401){
      localStorage.removeItem('crm_access_token');
      localStorage.removeItem('crm_session');
    }
    throw new Error(data?.error?.message||'Request failed');
  }
  return data?.data??data;
}
export function isTokenValid() {
  const token = localStorage.getItem('crm_access_token');
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

export const api={
  async login(body){
    const d=await request('/auth/login',{method:'POST',body:JSON.stringify(body)});
    localStorage.setItem('crm_access_token',d.accessToken);
    return d;
  },
  panel:()=>request('/panel/me'),
  dashboard:()=>request('/dashboard'),
  async list(type){
    const map={leads:'/crm/leads',contacts:'/crm/contacts',accounts:'/crm/accounts',deals:'/crm/deals',team:'/users',clients:'/platform/clients',billing:'/platform/plans',modules:'/platform/modules',activities:'/crm/activities'};
    if(!map[type])return[];
    return request(map[type]);
  }
};


