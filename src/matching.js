// Pure helpers shared by the room and tests.
export function connectionLabel(state){return ({idle:'Ready to chat',searching:'Finding someone…',connecting:'Connecting…',connected:'Connected',ended:'Chat ended',error:'Connection issue'})[state]||state;}
export function matchingPreference(kind,value,premium){return (kind==='country'||(premium&&kind==='region'))&&value?{pref_kind:kind,pref_value:value}:{pref_kind:'worldwide',pref_value:''};}
