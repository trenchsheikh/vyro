import {replay} from './rules'
import {supabase} from './config'

// A peer can request a refresh, never assert the result of a match.
export function cupHub(refresh){
 const listeners=new Set()
 let state={open:true,ready:false,cup:true},notify,closed=false,locked=false,last=0
 function set(data){
   if(closed)return
   state={...state,...data}
   listeners.forEach(fn=>fn())
 }
 return {
   get:()=>state,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
   toggle:()=>set({open:!state.open}),
   attach(send){notify=send},offline(){notify=null},dispose(){closed=true;listeners.clear()},
   receive(raw){if(raw==='sync'&&Date.now()-last>150){last=Date.now();refresh()}},
   sync({kind,game,now}){
     if(!game?.started||state.game?.seq===game.moves.length)return
     set({ready:true,seat:game.seat,game:replay(kind,game.id,game.moves,game.visible),
       ends:Date.now()+180000+Date.parse(game.started)-Date.parse(now),note:''})
   },
   async act(type,move){
     if(type!=='move'||locked||closed||!state.game||Date.now()>=state.ends)return
     locked=true
     try{
       const {error}=await supabase.functions.invoke('cup-play',{body:{bid:state.game.id,revision:state.game.seq,move}})
       if(error)throw error
       try{notify?.('sync')}catch{}
     }catch{set({note:'Move not saved. Check your turn and retry.'})}
     finally{await refresh();locked=false}
   }
 }
}
