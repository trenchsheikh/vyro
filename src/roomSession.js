// Realtime is only a wakeup hint. Every update comes from the authenticated
// RPC. Lost events or an unavailable socket cannot strand someone in queue.
export function watchRoom(client, userId, notify) {
  if (!client || !userId) return
  let channel, disposed = false
  const emit = online => { if (!disposed) notify(online) }
  client.realtime.setAuth().then(() => {
    if (disposed) return
    channel = client.channel('veyro:' + userId, { config: { private: true } })
    channel.on('broadcast', { event: 'wake' }, () => emit(true))
      .subscribe(status => emit(status === 'SUBSCRIBED'))
  }).catch(() => emit(false))
  return () => {
    disposed = true
    if (channel) client.removeChannel(channel).catch(() => {})
  }
}

export function search(s, api, preference, update, finish, requeue) {
  const session_id = s.cupSession || crypto.randomUUID()
  let inFlight = false, pending = false, lastPoll = 0, failures = 0
  let pollTimer, watchdog
  function skipped(){
    if(s.closed || !requeue || s.cupSession || s.skipped)return
    s.skipped=true
    requeue()
  }
  if(requeue && !s.cupSession){
    s.requestSkip=async()=>{
      if(s.closed || !s.id || s.skipping)return
      s.skipping=true
      try{
        const result=await api('leave',{session_id,skip:true})
        if(s.closed)return
        if(result.skipped)skipped()
        else s.wake()
      }finally{s.skipping=false}
    }
    // A peer closing WebRTC can beat the realtime wake-up. Check the server
    // once before treating a media failure as a terminal disconnect.
    s.connectionFailed=message=>{
      if(s.closed)return
      s.failure=message
      s.wake()
    }
  }
  const leave = () => api('leave', { session_id }).catch(() => {})
  s.detach = () => {
    clearTimeout(watchdog)
    clearTimeout(pollTimer)
    if(!s.skipped)leave()
  }

  function schedule(delay) {
    clearTimeout(pollTimer)
    pollTimer = setTimeout(poll, Math.max(delay, lastPoll + 650 - Date.now()))
  }

  s.wake = () => {
    if (s.closed) return
    if (inFlight) pending = true
    else schedule(0)
  }
  function armWatchdog() {
    clearTimeout(watchdog)
    watchdog = setTimeout(() => {
      if (!s.closed) finish('Connection lost. Please try again.')
    }, 15000)
  }
  async function poll(first = false) {
    if (s.closed || inFlight) return
    inFlight = true
    pending = false
    if (!first) lastPoll = Date.now()
    const pendingFailure=s.failure
    try {
      const data = first && !s.cupSession
        ? await api('queue', { ...preference, session_id })
        : await api('poll', { after: s.after, session_id })
      if (s.closed) {
        // Cancel may have reached the server before the original queue call.
        if (first) leave()
        return
      }
      if(data.state==='ended' && data.skipped && requeue && !s.cupSession)return skipped()
      if (data.state === 'ended') return finish('Chat ended. You can start another.')
      if (!['searching', 'matched'].includes(data.state) || (s.id && s.id !== data.match_id))
        return finish('This session is no longer active.')
      if(pendingFailure && !s.skipping)return finish(pendingFailure)
      failures = 0
      armWatchdog()
      if (data.state === 'matched') update(data)
      const interval = !s.realtime || (s.id && !s.connected) ? 1200 : 4000
      if (!s.closed) schedule(pending ? 0 : interval)
    } catch (e) {
      if (s.closed) return
      if (!first && !failures++ && /fetch|network|timeout/i.test(e.message)) schedule(850)
      else finish(e.message || 'Unable to connect. Try again.')
    } finally {
      inFlight = false
    }
  }
  armWatchdog()
  poll(true)
}
