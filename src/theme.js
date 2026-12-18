import {useSyncExternalStore} from 'react'

const key='veyro:theme'
const current=()=>document.documentElement.dataset.theme
function apply(value){
 const theme=value==='light'?'light':'dark'
 document.documentElement.dataset.theme=theme
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#f7f5ff':'#0b0b12')
 window.dispatchEvent(new Event(key))
}
try{apply(localStorage.getItem(key))}catch{apply('dark')}
window.addEventListener('storage',event=>{
 if(event.key===key||event.key===null)apply(event.newValue)
})
function subscribe(callback){
 window.addEventListener(key,callback)
 return ()=>window.removeEventListener(key,callback)
}
export const useTheme=()=>useSyncExternalStore(subscribe,current)
export function toggleTheme(){
 apply(current()==='light'?'dark':'light')
 try{localStorage.setItem(key,current())}catch{}
}
