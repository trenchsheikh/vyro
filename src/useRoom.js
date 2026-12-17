import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from './api.js';
import {iceServers} from './config.js';
import {mediaError} from './matching.js';

export function useRoom(){
 const [local,setLocal]=useState(null),[remote,setRemote]=useState(null),[state,setState]=useState('idle'),[error,setError]=useState(''),[peer,setPeer]=useState(null),[matchId,setMatchId]=useState(null),[mic,setMic]=useState(true),[camera,setCamera]=useState(true);
 const disposed=useRef(false), stream=useRef(null), pc=useRef(null), room=useRef(null), cursor=useRef(0), ice=useRef([]), timer=useRef(null), generation=useRef(0), active=useRef(false), lock=useRef(false), preference=useRef({pref_kind:'worldwide',pref_value:''});
 const resetPeer=()=>{if(pc.current){pc.current.onconnectionstatechange=null;pc.current.onicecandidate=null;pc.current.ontrack=null;pc.current.close();pc.current=null;}room.current=null;cursor.current=0;ice.current=[];setRemote(null);setPeer(null);setMatchId(null);};
 const cancelLoop=()=>{active.current=false;generation.current++;clearTimeout(timer.current);resetPeer();};
 const acquire=useCallback(async()=>{if(stream.current)return stream.current;setError('');try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access requires HTTPS or localhost.');const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:true});if(disposed.current){s.getTracks().forEach(t=>t.stop());return null;}stream.current=s;setLocal(s);setCamera(true);setMic(true);return s;}catch(e){setError(mediaError(e));return null;}},[]);
 const stopMedia=()=>{stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setLocal(null);};
 const send=async(kind,body,id)=>api('signal',{match_id:id,kind,body});
 async function makePeer(data,gen){
  resetPeer();room.current=data.match_id;setMatchId(data.match_id);setPeer(data.peer);setState('connecting');
  const servers=await iceServers();if(!active.current||generation.current!==gen||room.current!==data.match_id)return;
  const conn=new RTCPeerConnection({iceServers:servers});pc.current=conn;stream.current?.getTracks().forEach(t=>conn.addTrack(t,stream.current));
  conn.ontrack=e=>setRemote(e.streams[0]||new MediaStream([e.track]));
  conn.onicecandidate=e=>{if(e.candidate && room.current===data.match_id)send('ice',e.candidate.toJSON(),data.match_id).catch(()=>{});};
  conn.onconnectionstatechange=()=>{if(room.current!==data.match_id)return;if(conn.connectionState==='connected'){setState('connected');setError('');}else if(conn.connectionState==='failed'){setState('error');setError('Video connection failed. Try Next or check your network.');}else if(conn.connectionState==='disconnected'){setError('Connection interrupted. Waiting for recovery…');}};
  if(data.initiator){const offer=await conn.createOffer();await conn.setLocalDescription(offer);await send('offer',conn.localDescription.toJSON(),data.match_id);}
 }
 async function process(data,gen){
  if(!active.current||gen!==generation.current)return;
  if(data.state==='searching'){setState('searching');return;}
  if(data.state==='ended'){cancelLoop();setState('ended');return;}
  if(data.state!=='matched')return;
  if(room.current!==data.match_id)await makePeer(data,gen);
  if(!pc.current||gen!==generation.current)return;
  const conn=pc.current;
  for(const s of data.signals||[]){
    if(gen!==generation.current)return;
    if(s.id<=cursor.current)continue;
    if(s.kind==='ice'){if(conn.remoteDescription){try{await conn.addIceCandidate(s.body);}catch{}}else ice.current.push(s.body);}
    else if(s.kind==='offer'||s.kind==='answer'){
      await conn.setRemoteDescription(s.body);for(const candidate of ice.current){try{await conn.addIceCandidate(candidate);}catch{}}ice.current=[];
      if(s.kind==='offer'){await conn.setLocalDescription(await conn.createAnswer());await send('answer',conn.localDescription.toJSON(),data.match_id);}
    }
    cursor.current=Math.max(cursor.current,s.id);
  }
 }
 async function poll(gen){
  if(!active.current||gen!==generation.current)return;
  try{const data=await api('poll',{after:cursor.current});await process(data,gen);}
  catch(e){if(active.current&&gen===generation.current){cancelLoop();setError(e.message);setState('error');api('leave').catch(()=>{});}}
  if(active.current&&gen===generation.current)timer.current=setTimeout(()=>poll(gen),1250);
 }
 async function begin(pref=preference.current){
  if(lock.current)return;lock.current=true;cancelLoop();setError('');const gen=generation.current;
  try{const s=await acquire();if(!s||generation.current!==gen)return;preference.current=pref;active.current=true;setState('searching');
    const data=await api('queue',pref);if(!active.current||gen!==generation.current)return;await process(data,gen);if(active.current)timer.current=setTimeout(()=>poll(gen),1250);
  }catch(e){if(gen===generation.current){cancelLoop();setError(e.message);setState('error');api('leave').catch(()=>{});}}
  finally{lock.current=false;}
 }
 async function end(){cancelLoop();stopMedia();setState('idle');setError('');try{await api('leave');}catch{}}
 async function safety(action,reason,details){const id=room.current;if(!id)return;try{await api(action,{match_id:id,reason,details});cancelLoop();stopMedia();setState('ended');setError(action==='report'?'Report submitted. This person has also been blocked.':'Person blocked. You will not match again.');}catch(e){setError(e.message);}}
 function toggle(kind){const tracks=kind==='audio'?stream.current?.getAudioTracks():stream.current?.getVideoTracks();if(!tracks?.length)return;const next=!tracks[0].enabled;tracks.forEach(t=>t.enabled=next);(kind==='audio'?setMic:setCamera)(next);}
 useEffect(()=>{disposed.current=false;return()=>{disposed.current=true;active.current=false;generation.current++;clearTimeout(timer.current);if(pc.current){pc.current.onconnectionstatechange=null;pc.current.close();}stream.current?.getTracks().forEach(t=>t.stop());api('leave').catch(()=>{});};},[]);
 return {local,remote,state,error,peer,matchId,mic,camera,acquire,begin,end,safety,toggle};
}
