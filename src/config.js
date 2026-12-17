import { createClient } from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase=url&&key?createClient(url,key):null;
export const premiumPrice=import.meta.env.VITE_PREMIUM_PRICE || '';
export const countries=[
 ['GB','United Kingdom','Europe','🇬🇧'],['US','United States','North America','🇺🇸'],['CA','Canada','North America','🇨🇦'],['MX','Mexico','North America','🇲🇽'],['BR','Brazil','South America','🇧🇷'],['AR','Argentina','South America','🇦🇷'],['FR','France','Europe','🇫🇷'],['DE','Germany','Europe','🇩🇪'],['ES','Spain','Europe','🇪🇸'],['IT','Italy','Europe','🇮🇹'],['NL','Netherlands','Europe','🇳🇱'],['TR','Türkiye','Middle East','🇹🇷'],['AE','United Arab Emirates','Middle East','🇦🇪'],['SA','Saudi Arabia','Middle East','🇸🇦'],['QA','Qatar','Middle East','🇶🇦'],['OM','Oman','Middle East','🇴🇲'],['EG','Egypt','Africa','🇪🇬'],['NG','Nigeria','Africa','🇳🇬'],['ZA','South Africa','Africa','🇿🇦'],['MA','Morocco','Africa','🇲🇦'],['IN','India','Asia','🇮🇳'],['PK','Pakistan','Asia','🇵🇰'],['ID','Indonesia','Asia','🇮🇩'],['JP','Japan','Asia','🇯🇵'],['KR','South Korea','Asia','🇰🇷'],['PH','Philippines','Asia','🇵🇭'],['AU','Australia','Oceania','🇦🇺'],['NZ','New Zealand','Oceania','🇳🇿'],['OTHER','Other / prefer not to say','Other','🌍']
];
export const regions=[...new Set(countries.map(c=>c[2]).filter(x=>x!=='Other'))];
export const countryName=code=>countries.find(x=>x[0]===code)?.[1]||'Worldwide';
export const countryFlag=code=>countries.find(x=>x[0]===code)?.[3]||'🌍';
export async function rpc(name,params={}){if(!supabase)throw Error('VYRO’s backend is not configured. You can preview your camera, but live matching is unavailable.'); const {data,error}=await supabase.rpc(name,params);if(error)throw Error(error.message);return data;}
export async function iceServers(){
 const endpoint=import.meta.env.VITE_ICE_SERVER_ENDPOINT;
 if(!endpoint)return [{urls:'stun:stun.l.google.com:19302'}];
 const {data}=await supabase.auth.getSession();
 const res=await fetch(endpoint,{headers:{Authorization:'Bearer '+data.session.access_token}});
 if(!res.ok)throw Error('Video relay unavailable. Please retry.');
 const json=await res.json(); if(!Array.isArray(json.iceServers)||!json.iceServers.length)throw Error('Invalid relay configuration');return json.iceServers;
}
