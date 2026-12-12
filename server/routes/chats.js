import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';

const router = Router();
db.exec(`
  CREATE TABLE IF NOT EXISTS chat_threads (
    id INTEGER PRIMARY KEY,
    low INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    high INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    starter INTEGER NOT NULL REFERENCES users(id),
    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','dismissed')),
    UNIQUE(low,high)
  );
  CREATE TABLE IF NOT EXISTS chat_entries (
    id INTEGER PRIMARY KEY, thread INTEGER NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    sender INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX IF NOT EXISTS chat_entries_thread ON chat_entries(thread,id);
  CREATE TABLE IF NOT EXISTS chat_pins (
    owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    thread INTEGER NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    PRIMARY KEY(owner,thread)
  );
  CREATE TABLE IF NOT EXISTS chat_archives (
    owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    thread INTEGER NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    PRIMARY KEY(owner,thread)
  );
`);
function transaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try { const result=work(); db.exec('COMMIT'); return result; }
  catch(error) { db.exec('ROLLBACK'); throw error; }
}
const createThread=db.prepare('INSERT INTO chat_threads(low,high,starter,state) VALUES(?,?,?,?)');
const addEntry=db.prepare('INSERT INTO chat_entries(thread,sender,body) VALUES(?,?,?)');
function threadFor(a,b) {
  return db.prepare('SELECT * FROM chat_threads WHERE low=? AND high=?').get(Math.min(a,b),Math.max(a,b));
}
// Seed only the existing sample identities, on the demo server.
export function seedDemoChats() {
  const sample=name=>db.prepare('SELECT id FROM users WHERE username=? AND is_sample=1').get(name)?.id;
  const aarav=sample('aarav'), riya=sample('riya.sings'), kunal=sample('kunalchai');
  transaction(()=>{
    if(aarav && riya && !threadFor(aarav,riya)){
      const thread=createThread.run(Math.min(aarav,riya),Math.max(aarav,riya),riya,'pending').lastInsertRowid;
      addEntry.run(thread,riya,'Hey Aarav, are you coming to the Friday open mic?');
    }
    if(aarav && kunal && !threadFor(aarav,kunal)){
      const thread=createThread.run(Math.min(aarav,kunal),Math.max(aarav,kunal),kunal,'accepted').lastInsertRowid;
      addEntry.run(thread,kunal,'We’re meeting by the chai stall at six.');
      addEntry.run(thread,aarav,'See you there, Kunal!');
    }
  });
}
router.use('/chats',requireAuth,requireMember);
router.get('/chats',(req,res)=>{
  const id=req.user.id;
  res.json(db.prepare(`SELECT u.username,u.name,u.avatar,t.state,t.starter,e.body,e.sent_at,p.owner IS NOT NULL AS pinned, a.owner IS NOT NULL AS archived
    FROM chat_threads t JOIN users u ON u.id=CASE WHEN t.low=? THEN t.high ELSE t.low END
    JOIN chat_entries e ON e.id=(SELECT max(id) FROM chat_entries WHERE thread=t.id)
    LEFT JOIN chat_pins p ON p.thread=t.id AND p.owner=?
    LEFT JOIN chat_archives a ON a.thread=t.id AND a.owner=?
    WHERE (t.low=? OR t.high=?) AND t.state!='dismissed' ORDER BY e.id DESC`).all(id,id,id,id,id));
});
router.use('/chats/:username',(req,res,next)=>{
  const peer=db.prepare("SELECT id,name,username,avatar FROM users WHERE username=? AND access!='lister'").get(req.params.username);
  if(!peer || peer.id===req.user.id)return res.status(404).json({error:'Choose another neighbour.'});
  req.peer=peer; req.chat=threadFor(req.user.id,peer.id);next();
});
router.get('/chats/:username',(req,res)=>{
  const t=req.chat;
  res.json({peer:req.peer,state:t?.state||'new',starter:t?.starter,
    entries:t && t.state!=='dismissed'? db.prepare('SELECT * FROM chat_entries WHERE thread=? ORDER BY id').all(t.id):[]});
});
router.post('/chats/:username',(req,res)=>{
  const a=req.user.id,b=req.peer.id,body=req.body?.text;
  if(typeof body!=='string'||!body.trim()||body.trim().length>1000)return res.status(400).json({error:'Write 1–1000 characters.'});
  if(db.prepare('SELECT 1 FROM mutes WHERE (user_id=? AND muted_id=?) OR (user_id=? AND muted_id=?)').get(a,b,b,a))
    return res.status(403).json({error:'This conversation is unavailable.'});
  const saved=transaction(()=>{
    const t=threadFor(a,b);
    if(t && t.state!=='accepted')return false;
    const id=t?.id||createThread.run(Math.min(a,b),Math.max(a,b),a,'pending').lastInsertRowid;
    addEntry.run(id,a,body.trim());return true;
  });
  if(!saved)return res.status(409).json({error:'An introduction needs to be accepted before chatting.'});
  res.status(201).json({ok:true});
});
router.put('/chats/:username/introduction',(req,res)=>{
  const state=req.body?.state;
  if(!['accepted','dismissed'].includes(state))return res.status(400).json({error:'Choose Accept or Dismiss.'});
  const changed=db.prepare("UPDATE chat_threads SET state=? WHERE id=? AND starter!=? AND state='pending'").run(state,req.chat?.id??0,req.user.id);
  if(!changed.changes)return res.status(409).json({error:'This introduction is no longer pending.'});
  res.json({ok:true});
});
router.put('/chats/:username/pin',(req,res)=>{
  if(req.chat?.state!=='accepted'||typeof req.body?.pinned!=='boolean')return res.status(400).json({error:'Pin an accepted conversation.'});
  const sql=req.body.pinned?'INSERT OR IGNORE INTO chat_pins(owner,thread) VALUES(?,?)':'DELETE FROM chat_pins WHERE owner=? AND thread=?';
  db.prepare(sql).run(req.user.id,req.chat.id);res.json({ok:true});
});
router.put('/chats/:username/archive', (req, res) => {
  const archived = req.body?.archived;
  if (req.chat?.state !== 'accepted' || typeof archived !== 'boolean') {
    return res.status(400).json({ error: 'Archive an accepted conversation.' });
  }
  const sql = archived
    ? 'INSERT OR IGNORE INTO chat_archives(owner,thread) VALUES(?,?)'
    : 'DELETE FROM chat_archives WHERE owner=? AND thread=?';
  db.prepare(sql).run(req.user.id, req.chat.id);
  res.json({ ok: true });
});
export default router;
