import { createClient } from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase=url&&key?createClient(url,key,{auth:{flowType:'pkce',detectSessionInUrl:()=>false}}):null;
export const premiumPrice=import.meta.env.VITE_PREMIUM_PRICE || '';
import places from './countries.json';
export const countries=[...places,['OTHER','Prefer not to say','Other','🌍']];
export const regions=[...new Set(countries.map(c=>c[2]).filter(x=>x!=='Other'))];
export const countryName=code=>code==='OTHER'?'Worldwide':countries.find(x=>x[0]===code)?.[1]||'Worldwide';
export const countryFlag=code=>countries.find(x=>x[0]===code)?.[3]||'🌍';
export async function rpc(name,params={}){if(!supabase)throw Error('Veyro’s backend is not configured. Live matching is unavailable.'); const {data,error}=await supabase.rpc(name,params);if(error)throw Error(error.message);return data;}

export async function providers(){
 if(!supabase)return {}
 const response=await fetch(url.replace(/\/$/,'')+'/auth/v1/settings',{
  headers:{apikey:key},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'
 })
 if(!response.ok)throw Error('Cannot check sign-in methods')
 return (await response.json()).external||{}
}
