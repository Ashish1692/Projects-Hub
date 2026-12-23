// SQLite snapshots are independent of the DOM and written in order.
class LocalDB extends EventTarget {
 constructor(){
  super();this.queue=Promise.resolve();this.pending=0;this.source='New database';this.location='Browser';this.last=0
 }
 signal(kind,detail){this.dispatchEvent(new CustomEvent(kind,{detail}))}
 async open(validate){
  this.validate=validate
  this.SQL=await initSqlJs({wasmBinary:engineBytes})
  const copies=[]
  try{
   this.cache=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('localdb:devshop',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('data')
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
   })
   const snapshot=await this.io('snapshot')
   if(snapshot)copies.push({...snapshot,source:'Browser'})
   this.folder=await this.io('folder')
   this.undo=await this.io('undo')
  }catch(e){this.cache=null;this.warning='Browser storage unavailable'}
  if(window.DEVSHOP_DB)try{copies.push({...window.DEVSHOP_DB,bytes:this.decode(window.DEVSHOP_DB.data),source:'devshop.db.js'})}catch{this.warning='Unreadable db.js'}
  if(this.folder)try{
   if(await this.folder.queryPermission({mode:'readwrite'})==='granted'){
    const f=await this.file(this.folder,'devshop.sqlite')
    if(f){copies.push({bytes:new Uint8Array(await f.arrayBuffer()),savedAt:f.lastModified,source:this.folder.name});this.connected=true}
   }
  }catch{this.warning='Folder needs reconnection'}
  for(let c of copies.sort((a,b)=>b.savedAt-a.savedAt)){
   try{this.db=this.checked(c.bytes);this.source=c.source;this.last=c.savedAt;break}
   catch{this.connected=false;this.warning='Unreadable copy skipped. Check backups before reconnecting.'}
  }
  if(!this.db&&copies.length)throw Error('No readable snapshot. Storage left unchanged.')
  if(!this.db)this.db=this.checked()
  if(this.cache&&this.source!=='Browser'&&this.last){
   try{await this.io('snapshot',{bytes:this.bytes(),savedAt:this.last})}catch{this.warning='Browser storage is full. Export the database or use a folder.'}
  }
  return this
 }
 io(key,value){
  return new Promise((resolve,reject)=>{
   let write=value!==undefined,tx=this.cache.transaction('data',write?'readwrite':'readonly'),store=tx.objectStore('data')
   const op=write?store.put(value,key):store.get(key)
   tx.oncomplete=()=>resolve(op.result);tx.onabort=()=>reject(tx.error)
  })
 }
 checked(bytes){
  if(bytes&&!this.isSQLite(bytes))throw Error('Invalid SQLite file')
  const d=new this.SQL.Database(bytes)
  try{
   if(d.exec('PRAGMA integrity_check')[0].values[0][0]!=='ok')throw Error('Integrity check failed')
   if(bytes&&!d.exec("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('templates','drafts')").length)throw Error('Choose a Devshop database')
   d.run('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY,value TEXT);')
   const version=Number(d.exec("SELECT value FROM app_meta WHERE key='schema_version'")[0]?.values[0][0]||0)
   if(version>2)throw Error('This database needs a newer version of Devshop')
   d.run(`BEGIN;
    CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE COLLATE NOCASE,body TEXT NOT NULL);
   `)
   for(let table of ['templates','drafts']){
    if(!d.exec('PRAGMA table_info('+table+')')[0].values.some(c=>c[1]==='updated'))d.run('ALTER TABLE '+table+' ADD COLUMN updated INTEGER NOT NULL DEFAULT 0')
    for(let [body] of d.exec('SELECT body FROM '+table)[0]?.values||[])this.validate(body)
   }
   d.run("INSERT OR REPLACE INTO app_meta VALUES('schema_version','2');COMMIT")
   return d
  }catch(e){d.close();throw e}
 }
 bytes(){let bytes=this.db.export();this.db.run('PRAGMA foreign_keys=ON;PRAGMA trusted_schema=OFF');return bytes}
 all(sql,params=[]){
  let st=this.db.prepare(sql),out=[]
  try{st.bind(params);while(st.step())out.push(st.getAsObject());return out}finally{st.free()}
 }
 run(sql,params=[]){this.db.run(sql,params);return this.persist()}
 draft(){return this.all('SELECT body FROM drafts WHERE id=1')[0]?.body}
 writeDraft(json){return this.run('INSERT OR REPLACE INTO drafts(id,body,updated) VALUES(1,?,?)',[json,Date.now()])}
 list(){return this.all('SELECT id,name,updated FROM templates ORDER BY updated DESC,id DESC')}
 get(id){return this.validate(this.all('SELECT body FROM templates WHERE id=?',[id])[0].body)}
 create(name,body){return this.run('INSERT INTO templates(name,body,updated) VALUES(?,?,?)',[name,JSON.stringify(body),Date.now()])}
 async remove(id){await this.safety();return this.run('DELETE FROM templates WHERE id=?',[id])}
 decode(data){return Uint8Array.from(atob(data),c=>c.charCodeAt(0))}
 script(bytes,savedAt=Date.now()){
  let str='';for(let i=0;i<bytes.length;i+=24576)str+=String.fromCharCode(...bytes.subarray(i,i+24576))
  return 'window.DEVSHOP_DB = '+JSON.stringify({savedAt,data:btoa(str)})+';'
 }
 isSQLite(b){return new TextDecoder().decode(b.slice(0,16))==='SQLite format 3\0'}
 async read(file){
  const b=new Uint8Array(await file.arrayBuffer());if(this.isSQLite(b))return b
  const data=new TextDecoder().decode(b).match(/"data"\s*:\s*"([a-zA-Z0-9+/=]+)"/)?.[1]
  if(!data)throw Error('Choose a Devshop SQLite file or db.js snapshot')
  return this.decode(data)
 }
 async file(dir,n){try{return await (await dir.getFileHandle(n)).getFile()}catch(e){if(e.name!=='NotFoundError')throw e}}
 async write(dir,n,data){
  const handle=await dir.getFileHandle(n,{create:true}),writer=await handle.createWritable()
  try{await writer.write(data);await writer.close()}catch(e){await writer.abort().catch(()=>{});throw e}
 }
 persist(){
  const bytes=this.bytes(),savedAt=Date.now()
  this.pending++;this.signal('saving')
  const op=this.queue.then(async()=>{
   let browser=false,folder=false
   try{if(this.cache){await this.io('snapshot',{bytes,savedAt});browser=true}}catch{this.warning='Browser save failed'}
   if(this.connected)try{
    await this.backup('auto',bytes)
    await this.write(this.folder,'devshop.sqlite',bytes)
    await this.write(this.folder,'devshop.db.js',this.script(bytes,savedAt))
    folder=true
   }catch(e){this.connected=false;this.warning='Folder write failed. Reconnect to sync.'}
   if(!browser&&!folder)throw Error('No writable storage. Export a database copy.')
   this.location=folder?this.folder.name:'Browser';this.last=savedAt;this.failed=false
  })
  this.queue=op.catch(e=>{this.failed=true;this.signal('error',e.message)}).finally(()=>{this.pending--;if(!this.pending&&!this.failed)this.signal('saved')})
  return op
 }
 async connect(dir,decide){
  if(await dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Folder permission required')
  await this.queue
  const existing=await this.file(dir,'devshop.sqlite'),js=await this.file(dir,'devshop.db.js')
  let replacement
  if(existing||(js&&js.size>150)){
   const choice=decide(dir.name)
   if(!choice)return
   if(choice==='load')replacement=this.checked(await this.read(existing||js))
   const safe=await dir.getDirectoryHandle('backups',{create:true})
   for(let f of [existing,js])if(f)await this.write(safe,'before-sync-'+Date.now()+'-'+f.name,f)
   if(replacement)await this.safety()
  }
  if(this.cache)await this.io('folder',dir)
  this.folder=dir;this.connected=true;this.warning=''
  if(replacement)this.swap(replacement,dir.name)
  await this.persist()
 }
 async disconnect(){await this.queue;if(this.cache)await this.io('folder',null);this.connected=false;this.folder=null;this.location='Browser';this.warning='';await this.persist()}
 async backups(){
  if(!this.connected)return []
  const dir=await this.folder.getDirectoryHandle('backups',{create:true}),names=[]
  for await(let [n,h] of dir.entries())if(h.kind==='file'&&n.endsWith('.sqlite'))names.push(n)
  return names.sort().reverse()
 }
 async backup(label,bytes=this.bytes()){
  if(!this.connected){this.signal('download',{name:'devshop-'+label+'-'+Date.now()+'.sqlite',bytes});return}
  const dir=await this.folder.getDirectoryHandle('backups',{create:true})
  let now=new Date(),stamp=label==='auto'?new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10):now.toISOString().replace(/:/g,'-')
  let name='devshop-'+label+'-'+stamp+'.sqlite'
  if(label==='auto'&&await this.file(dir,name))return
  await this.write(dir,name,bytes)
  if(label==='auto')for(let n of (await this.backups()).filter(n=>/^devshop-auto-\d{4}-\d\d-\d\d\.sqlite$/.test(n)).slice(14))await dir.removeEntry(n)
 }
 async safety(){
  await this.queue
  const bytes=this.bytes()
  if(this.cache)await this.io('undo',bytes)
  if(this.connected||!this.cache)await this.backup('before-change',bytes)
  this.undo=bytes
 }
 swap(next,source){this.db.close();this.db=next;this.source=source;this.signal('replaced')}
 async replace(bytes,source){
  const next=this.checked(bytes)
  await this.safety();this.swap(next,source);await this.persist()
 }
 inspect(sql){
  const temp=new this.SQL.Database(this.bytes())
  try{
   temp.run('PRAGMA query_only=ON')
   const st=temp.prepare(sql),columns=st.getColumnNames(),values=[]
   try{while(values.length<500&&st.step())values.push(st.get());return {columns,values}}finally{st.free()}
  }finally{temp.close()}
 }
}
