// Exact age is opt-in for this tab. Never infer it from matching preferences.
export function publicAge(value){
  if(!/^\d{2,3}$/.test(String(value)))return ''
  const n=Number(value)
  return n>=18&&n<=120?String(n):''
}
export function readIntroAge(id){
  try{return id?publicAge(sessionStorage.getItem('veyro:intro:'+id)):''}
  catch{return ''}
}
export function saveIntroAge(id,value){
  if(!id)return
  try{
    const key='veyro:intro:'+id
    const age=publicAge(value)
    if(age)sessionStorage.setItem(key,age)
    else sessionStorage.removeItem(key)
  }catch{}
}
