import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { Spinner, TopBar } from '../components/ui.jsx';

const stamp = iso => new Date(iso).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
export default function Chats() {
  const {username}=useParams();
  return <ChatPage key={username||'inbox'} username={username}/>;
}
function ChatPage({username}){
  const {me}=useApp();
  const navigate=useNavigate();
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [draft,setDraft]=useState(''),[lookup,setLookup]=useState(''),[revision,refresh]=useState(0);
  const route=username?'/chats/'+encodeURIComponent(username):'/chats';
  useEffect(()=>{
    const ctl=new AbortController();
    let fetching=false;
    async function load(){
      if(fetching)return;
      fetching=true;
      try {const value=await api(route,{signal:ctl.signal});if(!ctl.signal.aborted)setData(value);}
      catch(e){if(!ctl.signal.aborted)setError(e.message)}
      finally{fetching=false}
    }
    load();
    const timer=setInterval(load,4000);
    return ()=>{ctl.abort();clearInterval(timer)};
  },[route,revision]);
  async function change(path,method,body,onSuccess){
    if(busy)return;
    setBusy(true);setError('');
    try{await api(path,{method,body});onSuccess?.();refresh(n=>n+1)}
    catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  function intro(name,state){
    return change('/chats/'+encodeURIComponent(name)+'/introduction','PUT',{state},
      ()=>{if(state==='accepted')navigate('/messages/'+encodeURIComponent(name));else if(username)navigate('/messages')});
  }
  const buttons=name=><div className="dm-actions"><button className="btn primary sm" disabled={busy} onClick={()=>intro(name,'accepted')}>Accept</button><button className="btn soft sm" disabled={busy} onClick={()=>intro(name,'dismissed')}>Dismiss</button></div>;
  function group(title,rows){
    if(!rows.length)return null;
    return <section className="dm-group"><h2>{title}</h2>{rows.map(r=><article className="dm-row" key={r.username}>
      <div><Link className="dm-peer" to={'/messages/'+r.username}><Avatar user={r} size={38}/><span><strong>{r.name}</strong><small>{r.body}</small></span></Link>
      {r.state==='accepted'&&<button className="dm-pin" aria-label={(r.pinned?'Unpin ':'Pin ')+r.name} aria-pressed={!!r.pinned} disabled={busy} onClick={()=>change('/chats/'+r.username+'/pin','PUT',{pinned:!r.pinned})}><Icon name="bookmark" size={18}/>{r.pinned?'Unpin':'Pin'}</button>}</div>
      {r.state==='pending'&&r.starter!==me.id&&buttons(r.username)}</article>)}</section>;
  }
  const rows=Array.isArray(data)?data:[];
  const canWrite=data&&['accepted','new'].includes(data.state);
  return <div className="page dm-page"><TopBar back title={username?(data?.peer.name||'Chat'):'Chats'}/><div className="dm-content">
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<Spinner/>}
    {!username&&<>
      <form className="dm-find" onSubmit={e=>{e.preventDefault();const name=lookup.trim().replace(/^@/,'');if(name)navigate('/messages/'+encodeURIComponent(name))}}>
        <input aria-label="Neighbour username" placeholder="Neighbour’s @username" value={lookup} onChange={e=>setLookup(e.target.value)}/><button className="btn soft sm" disabled={!lookup.trim()}>New chat</button>
      </form>
      {group('Introductions',rows.filter(r=>r.state==='pending'&&r.starter!==me.id))}
      {group('Pinned',rows.filter(r=>r.pinned))}
      {group('Conversations',rows.filter(r=>r.state==='accepted'&&!r.pinned))}
      {group('Awaiting a reply',rows.filter(r=>r.state==='pending'&&r.starter===me.id))}
      {data&&!rows.length&&<p className="dim">Send a neighbour a short introduction to start a chat.</p>}
    </>}
    {username&&data&&<>
      <Link to="/messages" className="dm-back">All chats</Link>
      <div className="dm-log">{data.entries.map(m=><article key={m.id}><header><strong>{m.sender===me.id?'You':data.peer.name}</strong><time dateTime={m.sent_at}>{stamp(m.sent_at)}</time></header><p>{m.body}</p></article>)}</div>
      {data.state==='pending'&&(me.id===data.starter?<p className="dim">Introduction sent. You can chat once it’s accepted.</p>:buttons(username))}
      {data.state==='dismissed'&&<p className="dim">This chat is closed.</p>}
      {canWrite&&<form className="dm-compose" onSubmit={e=>{e.preventDefault();if(draft.trim())change(route,'POST',{text:draft.trim()},()=>setDraft(''))}}>
        <label htmlFor="dm-text">{data.state==='new'?'Introduce yourself':'Message'}</label>
        <textarea id="dm-text" placeholder={data.state==='new'?'Say hello to '+data.peer.name.split(' ')[0]+'…':'Write a message…'} rows={2} maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button className="btn primary sm" disabled={!draft.trim()||busy}>{data.state==='new'?'Send introduction':'Send'}</button>
      </form>}
    </>}
  </div></div>;
}
