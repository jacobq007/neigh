import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { Sheet, Spinner, TopBar } from '../components/ui.jsx';

const archiveUrl = '/messages?view=archived';
const stamp = iso => new Date(iso).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
export default function Chats() {
  const {username}=useParams();
  const [search] = useSearchParams();
  return <ChatPage key={username||'inbox'} username={username} archiveView={search.get('view') === 'archived'}/>;
}
// Keep the conversation link's normal tap and keyboard behaviour.
function ConversationLink({ row, onOptions, archiveView }) {
  const press = useRef(null);
  const suppressClick = useRef(false);
  const available = row.state === 'accepted';
  function cancel() {
    clearTimeout(press.current?.timer);
    press.current = null;
  }
  useEffect(() => {
    window.addEventListener('scroll', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      window.removeEventListener('scroll', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);
  function begin(event) {
    cancel();
    suppressClick.current = false;
    if (!available || !event.isPrimary || event.button !== 0) return;
    const link = event.currentTarget;
    const timer = setTimeout(() => {
      suppressClick.current = true;
      onOptions(row, link);
    }, 500);
    press.current = { timer, x: event.clientX, y: event.clientY };
  }
  function move(event) {
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancel();
  }
  function context(event) {
    if (!available) return;
    event.preventDefault();
    if (event.nativeEvent.pointerType === 'touch') return;
    cancel();
    onOptions(row, event.currentTarget);
  }
  return <Link className="dm-peer" to={'/messages/'+row.username+(archiveView?'?view=archived':'')} draggable={false}
    aria-haspopup={available ? 'dialog' : undefined}
    aria-keyshortcuts={available ? 'Shift+F10' : undefined}
    onPointerDown={begin} onPointerMove={move} onPointerUp={cancel}
    onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={context}
    onKeyDown={event => {
      if (available && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
        event.preventDefault();
        onOptions(row, event.currentTarget);
      }
    }}
    onClick={event => {
      if (suppressClick.current) { event.preventDefault(); suppressClick.current = false; }
    }}>
    <Avatar user={row} size={38}/><span><strong>{row.name}</strong><small>{row.body}</small></span>
  </Link>;
}
function ChatPage({username, archiveView}){
  const {me}=useApp();
  const navigate=useNavigate();
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [draft,setDraft]=useState(''),[lookup,setLookup]=useState(''),[revision,refresh]=useState(0);
  const [optionsFor,setOptionsFor]=useState(null);
  const opener=useRef(null);
  function showOptions(row,element) {
    opener.current=element;
    setOptionsFor(row.username);
  }
  function closeOptions() {
    setOptionsFor(null);
    opener.current?.focus({preventScroll:true});
  }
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
      <div><ConversationLink row={r} onOptions={showOptions} archiveView={archiveView}/></div>
      {r.state==='pending'&&r.starter!==me.id&&buttons(r.username)}</article>)}</section>;
  }
  const rows=Array.isArray(data)?data:[];
  const archived=rows.filter(r=>r.archived);
  const selected=rows.find(r=>r.username===optionsFor && r.state==='accepted');
  const canWrite=data&&['accepted','new'].includes(data.state);
  return <div className="page dm-page"><TopBar back={!!username || !archiveView}
    left={!username && archiveView && <Link className="icon-btn" to="/messages" replace aria-label="Back to Chats"><Icon name="back" size={24}/></Link>}
    title={username?(data?.peer.name||'Chat'):archiveView?'Archived chats':'Chats'}/><div className="dm-content">
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<Spinner/>}
    {!username&&!archiveView&&<>
      <form className="dm-find" onSubmit={e=>{e.preventDefault();const name=lookup.trim().replace(/^@/,'');if(name)navigate('/messages/'+encodeURIComponent(name))}}>
        <input aria-label="Neighbour username" placeholder="Neighbour’s @username" value={lookup} onChange={e=>setLookup(e.target.value)}/><button className="btn soft sm" disabled={!lookup.trim()}>New chat</button>
      </form>
      {archived.length>0 && <Link to={archiveUrl} className="dm-archive-link">
        <Icon name="archive" size={20}/>
        <span className="dm-archive-label">Archived chats</span>
        <span className="dm-archive-count">{archived.length}</span>
        <Icon name="chevronRight" size={16}/>
      </Link>}
      {group('Introductions',rows.filter(r=>r.state==='pending'&&r.starter!==me.id))}
      {group('Pinned',rows.filter(r=>!r.archived&&r.pinned))}
      {group('Conversations',rows.filter(r=>r.state==='accepted'&&!r.archived&&!r.pinned))}
      {group('Awaiting a reply',rows.filter(r=>r.state==='pending'&&r.starter===me.id))}
      {data&&!rows.length&&<p className="dim">Send a neighbour a short introduction to start a chat.</p>}
    </>}
    {!username&&archiveView&&data&&(
      archived.length ? group('Conversations',archived) : <p className="dim">No archived chats.</p>
    )}
    {username&&data&&<>
      <Link to={archiveView?archiveUrl:'/messages'} className="dm-back">{archiveView?'Archived chats':'All chats'}</Link>
      <div className="dm-log">{data.entries.map(m=><article key={m.id}><header><strong>{m.sender===me.id?'You':data.peer.name}</strong><time dateTime={m.sent_at}>{stamp(m.sent_at)}</time></header><p>{m.body}</p></article>)}</div>
      {data.state==='pending'&&(me.id===data.starter?<p className="dim">Introduction sent. You can chat once it’s accepted.</p>:buttons(username))}
      {data.state==='dismissed'&&<p className="dim">This chat is closed.</p>}
      {canWrite&&<form className="dm-compose" onSubmit={e=>{e.preventDefault();if(draft.trim())change(route,'POST',{text:draft.trim()},()=>setDraft(''))}}>
        <label htmlFor="dm-text">{data.state==='new'?'Introduce yourself':'Message'}</label>
        <textarea id="dm-text" placeholder={data.state==='new'?'Say hello to '+data.peer.name.split(' ')[0]+'…':'Write a message…'} rows={2} maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button className="btn primary sm" disabled={!draft.trim()||busy}>{data.state==='new'?'Send introduction':'Send'}</button>
      </form>}
    </>}
  </div>
    <Sheet open={!!selected} onClose={closeOptions} title={selected?.name}>
      {selected && <div className="menu-list"><button autoFocus disabled={busy} onClick={() => {
        const pinned = !selected.pinned;
        change('/chats/'+selected.username+'/pin','PUT',{pinned},closeOptions);
      }}><Icon name="bookmark" size={19}/>{selected.pinned ? 'Unpin chat' : 'Pin chat'}</button>
        <button disabled={busy} onClick={()=>change('/chats/'+encodeURIComponent(selected.username)+'/archive','PUT',
          {archived:!selected.archived},closeOptions)}>
          <Icon name="archive" size={19}/>
          {selected.archived ? 'Unarchive chat' : 'Archive chat'}
        </button></div>}
    </Sheet>
  </div>;
}
