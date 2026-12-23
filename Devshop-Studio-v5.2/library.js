let storeDB=null
function dbStatus(){
 if(!storeDB)return statusText('Storage unavailable')
 const db=storeDB
 statusText(db.pending?'Saving…':db.failed?'Save failed':db.warning?'Check storage':db.connected?'Saved · Folder':db.folder?'Browser · Reconnect':'Saved · Browser')
 $('#status').title=db.warning||'Data & backups'
}
function dbDownload(name,bytes){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function boot(){
 document.body.inert=true
 try{
  let db=await new LocalDB().open(readProject)
  storeDB=db
  for(let n of ['saving','saved','error'])db.addEventListener(n,e=>{dbStatus();if(e.detail)toast(e.detail)})
  db.addEventListener('download',e=>dbDownload(e.detail.name,e.detail.bytes))
  db.addEventListener('replaced',()=>{
   clearTimeout(timer);dirty=false;doc=readProject(db.draft()||JSON.stringify(templates[1]));previous=JSON.stringify(doc);historyBack=[];forward=[];mode=0;current=0;render();go(0)
  })
  if(db.draft())doc=readProject(db.draft())
  else if(!db.last)await db.writeDraft(JSON.stringify(doc))
  else doc=clone(templates[1])
  if(db.warning)toast(db.warning)
 }catch(e){toast(e.message+' · Export your work before closing.')}
 finally{previous=JSON.stringify(doc);render();scale(0);dbStatus();document.body.inert=false}
}
function templateCopy(name,filled){
 let t=clone(doc);delete t.defaults;t.type=name;t.name='Untitled '+name
 if(!filled){t.heading='';t.meta=''}
 for(let s of t.sections){
  s.name=s.defaultName??s.name
  s.introText=s.defaultValue??(filled?s.introText:'')
  for(let b of s.blocks){
   if(b.kind==='Table')b.rows=b.rows.map((row,r)=>row.map((v,c)=>b.cells?.[r]?.[c]?.defaultValue??(filled||!r?v:'')))
   else b.html=b.defaultValue??(filled||b.kind==='Heading'?b.html:'')
   if(b.kind==='Field')b.label=b.defaultLabel??b.label
  }
 }
 return readProject(JSON.stringify(t))
}
function saveTemplate(){
 if(!storeDB)return toast('Storage unavailable. Export JSON instead.')
 save()
 modal('Save as new template',`<form id="templateForm"><label>Template name<input name="title" required maxlength="100" value="${esc(doc.type)} copy"></label>
 <p>Explicit defaults take priority. Headings, field names, table headers, page headers and footers are retained.</p>
 <label class="keep"><input type="checkbox" name="filled" checked> Include current content where no default is set</label>
 <p>Clear this option for a reusable blank form. Review hidden sections before sharing.</p>
 <div class="error"></div><div class="row"><button type="button" onclick="dlg.close()">Cancel</button><button class="primary">Save copy</button></div></form>`)
 let form=$('#templateForm'),name=form.elements.title
 name.select()
 form.onsubmit=async e=>{
  e.preventDefault();let n=name.value.trim()
  try{
   if(!n||[...storeDB.list().map(x=>x.name),...templates.map(x=>x.type)].some(x=>x.toLowerCase()===n.toLowerCase()))throw Error('Enter a unique template name.')
   form.querySelector('.primary').disabled=true
   await storeDB.create(n,templateCopy(n,form.elements.filled.checked))
   gallery();toast('Template saved. Your draft is unchanged.')
  }catch(e){form.querySelector('.error').textContent=e.message;form.querySelector('.primary').disabled=false}
 }
}
function gallery(){
 const mine=storeDB?.list()||[]
 function card(title,detail,action,id){
  return '<div class="card"><button onclick="'+esc(action)+'">'+icon(id?'Copy':'LayoutTemplate',21)+'<b>'+esc(title)+'</b><span>'+esc(detail)+'</span></button>'+
   (id?'<button class="remove" title="Delete template" onclick="removeTemplate('+Number(id)+')">'+icon('Trash2',14)+'</button>':'')+'</div>'
 }
 modal('Templates',`<div class="library"><div class="actions"><input type="search" aria-label="Search templates" placeholder="Search templates…" oninput="searchCards(this.value)">
 <button onclick="start(-1)">＋ Blank template</button><button onclick="start(-2)">Copy draft</button><button class="primary" onclick="saveTemplate()">Save as template</button></div>
 <h3>My templates · ${mine.length}</h3><div class="cards">${mine.map(x=>card(x.name,'Saved copy','replaceDoc(storeDB.get('+Number(x.id)+'),0)',x.id)).join('')}
 ${doc.defaults?card('Previous defaults','From v5','start(-3)'):''}</div>
 ${mine.length?'':'<p>Start with a blank layout or choose a built-in template, then save a copy here.</p>'}
 <h3>Built-in templates · ${templates.length}</h3><div class="cards">${templates.map((t,i)=>card(t.type,t.sections.length+' sections','start('+i+')')).join('')}</div><p id="noMatches" hidden>No matching templates.</p></div>`)
}
function searchCards(v){
 for(let el of all('.card'))el.hidden=!el.textContent.toLowerCase().includes(v.trim().toLowerCase())
 $('#noMatches').hidden=!!$('.card:not([hidden])')
}
async function removeTemplate(id){
 if(!confirm('Delete this saved template? Your active draft will stay open.'))return
 try{await storeDB.remove(id);gallery()}catch(e){alert(e.message)}
}
function csvRows(rows){
 return '\uFEFF'+rows.map(row=>row.map(v=>{let x=String(v??'');if(typeof v==='string'&&/^[\s]*[=+@-]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'}).join(',')).join('\r\n')
}
async function dataPanel(tab=0){
 const db=storeDB
 if(!db)return alert('Local database unavailable. Use JSON export to preserve this draft.')
 if(dirty)save()
 const buttons=['Storage','Backups','Import & export','Tables','SQL']
 modal('Data & backups','<div id="dbPanel"><div class="actions">'+buttons.map((s,i)=>'<button class="'+(tab===i?'primary':'')+'" onclick="dataPanel('+i+')">'+s+'</button>').join('')+'</div><div id="dbBody"></div><p class="error" role="status"></p></div>')
 const el=$('#dbBody'),notice=$('#dbPanel .error')
 function action(label,fn,primary=false){
  let b=document.createElement('button');b.textContent=label;b.className=primary?'primary':'dbAction'
  b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){if(e.name!=='AbortError')notice.textContent=e.message}finally{b.disabled=false}}
  el.append(b)
 }
 async function change(fn){await fn();dataPanel(tab)}
 const undo=()=>{if(db.undo)action('Undo last replacement or deletion',()=>confirm('Replace this database with the safety copy?')&&change(()=>db.replace(db.undo,'Undo')))}
 if(tab===0){
  el.innerHTML=`<h3>${db.connected?'Connected to '+esc(db.folder.name):'Browser storage'}</h3>
  <p>Loaded from ${esc(db.source)} · ${db.list().length} saved templates · ${(db.bytes().length/1024).toFixed(1)} KB · Schema 2</p>
  <p>Last save · ${db.last?new Date(db.last).toLocaleString():'Pending'}<br>Integrity check · ${esc(db.all('PRAGMA integrity_check')[0].integrity_check)}</p>
  <p>Autosave stores your draft and templates in this browser. Connect a folder for devshop.sqlite, devshop.db.js and daily backups. Use one editing window at a time.</p>
  <p class="error">${esc(db.warning||'')}</p>`
  const decide=name=>confirm('Load the database in '+name+'? Cancel to see the option to keep this browser copy.')?'load':confirm('Overwrite the files in this folder with the browser copy? The existing files will be backed up first.')?'overwrite':null
  if(window.showDirectoryPicker){
   if(db.folder&&!db.connected)action('Reconnect '+db.folder.name,()=>change(()=>db.connect(db.folder,decide)),true)
   action('Choose folder',async()=>{const dir=await window.showDirectoryPicker({mode:'readwrite'});await change(()=>db.connect(dir,decide))},true)
   if(db.folder)action('Disconnect',()=>change(()=>db.disconnect()))
  }else el.innerHTML+='<p>Use Chrome or Edge for working-folder access.</p>'
  action('Save now',()=>change(()=>db.persist()))
 }else if(tab===1){
  el.innerHTML='<h3>Backups</h3><p>'+(db.connected?'The latest 14 daily backups are retained. Manual and safety copies stay in the folder.':'Connect a working folder for dated backups or download a copy now.')+'</p>'
  action(db.connected?'Create backup':'Download backup',()=>change(()=>db.backup('manual')),true);undo()
  try{for(let n of await db.backups())action('Restore · '+n,async()=>{if(confirm('Restore '+n+'?')){const dir=await db.folder.getDirectoryHandle('backups');await change(async()=>db.replace(await db.read(await db.file(dir,n)),n))}})}catch(e){notice.textContent=e.message}
 }else if(tab===2){
  el.innerHTML='<h3>Complete database</h3><p>Includes the active draft and all saved templates. Files are unencrypted. Import replaces the database after validation and keeps a safety copy.</p>'
  action('Download SQLite',()=>dbDownload('devshop.sqlite',db.bytes()),true)
  action('Download db.js',()=>dbDownload('devshop.db.js',db.script(db.bytes())))
  let input=document.createElement('input');input.type='file';input.accept='.sqlite,.db,.js';input.hidden=true;el.append(input)
  action('Import database',()=>input.click())
  input.onchange=async()=>{try{let f=input.files[0];if(f&&confirm('Replace all templates and the draft with this database?'))await change(async()=>db.replace(await db.read(f),f.name))}catch(e){notice.textContent=e.message}input.value=''}
  undo()
 }else{
  let table=document.createElement('select'),box=document.createElement('textarea'),result=document.createElement('div'),rows=[]
  function show(cols,values){
   rows=[cols,...values];result.innerHTML='<p>'+values.length+' rows shown · up to 500</p><div class="results"><table>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(String(x??'').slice(0,300))+'</td>').join('')+'</tr>').join('')+'</table></div>'
  }
  if(tab===3){
   for(let t of db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))table.add(new Option(t.name,t.name))
   const identifier=()=>'"'+table.value.replaceAll('"','""')+'"'
   function view(sql){let {columns,values}=db.inspect(sql);show(columns,values)}
   el.append(table);table.onchange=()=>view('SELECT * FROM '+identifier());table.onchange()
   action('Rows',()=>table.onchange());action('Schema',()=>view('PRAGMA table_info('+identifier()+')'))
   action('Export table CSV',()=>{let data=db.db.exec('SELECT * FROM '+identifier())[0];dbDownload(table.value+'.csv',csvRows(data?[data.columns,...data.values]:[db.all('PRAGMA table_info('+identifier()+')').map(x=>x.name)]))})
  }else{
   box.value='SELECT id, name, updated FROM templates ORDER BY updated DESC';el.innerHTML='<p>Read-only SQL · queries run on a disposable snapshot.</p>';el.append(box)
   action('Run query',()=>{notice.textContent='';if(!/^\s*(SELECT|WITH|EXPLAIN)\b/i.test(box.value))throw Error('Enter a read-only query.');const r=db.inspect(box.value);show(r.columns,r.values)},true)
   action('Download results CSV',()=>dbDownload('query.csv',csvRows(rows)))
  }
  el.append(result)
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty)save()})
window.addEventListener('pagehide',()=>{if(dirty)save()})
