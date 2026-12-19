import {start,apply,titles} from './rules.js'
export {titles}

// One reliable, ordered transport per call. Only moves cross the wire.
// Each client validates the sender's seat, invitation, sequence and rules.
export function arcade(priority){
  let state={ready:false,open:false},send,timer,closed=false
  const listeners=new Set()
  function set(patch){
    state={...state,...patch}
    listeners.forEach(fn=>fn())
  }
  function clear(note){
    clearTimeout(timer)
    set({game:null,pending:null,note,open:!!note})
  }
  function event(msg,local){
    const {game,pending}=state
    if(!msg||typeof msg.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(msg.id))return false
    const {type,id,kind}=msg
    if(type==='invite'){
      if(typeof kind!=='string'||!Object.hasOwn(titles,kind)||game?.result===null)return false
      // Crossed invites converge on the caller's offer.
      if(pending&&(local||!pending.mine||priority))return false
      clearTimeout(timer)
      set({pending:{kind,id,mine:local},open:true,game:null,note:''})
      if(local)timer=setTimeout(()=>act('end'),45000)
    }else if(type==='end'&&(pending?.id===id||game?.id===id)){
      clear(local?'':game?'Game ended':pending.mine?'Invitation declined':'Invitation closed')
    }else if(type==='accept'&&pending?.id===id&&pending.mine!==local){
      clearTimeout(timer)
      set({game:start(pending.kind,id),seat:local?1:0,pending:null,open:true})
    }else if(type==='move'&&game?.id===id&&game.result===null&&msg.seq===game.seq&&game.turn===(local?state.seat:1-state.seat)){
      const next=apply(game,msg.move)
      if(!next)return false
      if(local&&next.result!==null)globalThis.veyroMetric?.('game_finish')
      set({game:next})
    }else return false
    return true
  }
  function act(type,value){
    if(!state.ready||closed)return
    const msg=type==='invite'?{type,id:crypto.randomUUID(),kind:value}:
      {type,id:state.pending?.id||state.game?.id,seq:state.game?.seq,move:value}
    if(event(msg,true)){
      try{send(JSON.stringify(msg));if(type==='invite')globalThis.veyroMetric?.('invite');if(type==='accept')globalThis.veyroMetric?.('game_'+state.game.kind)}catch{offline()}
    }
  }
  function offline(){
    clearTimeout(timer)
    if(!closed)set({ready:false,game:null,pending:null,note:'Game connection lost'})
  }
  let count=0,until=0
  return {
    get:()=>state,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    toggle(){set({open:!state.open,note:''})},act,
    attach(fn){if(!closed){send=fn;set({ready:true})}},
    receive(raw){
      if(closed||!state.ready||typeof raw!=='string'||raw.length>200)return
      if(Date.now()>until){until=Date.now()+1000;count=0}
      if(++count>60)return offline()
      let data
      try{data=JSON.parse(raw)}catch{return}
      event(data,false)
    },
    offline,dispose(){closed=true;clearTimeout(timer);listeners.clear()}
  }
}
