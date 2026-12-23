const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],page=$('article'),dlg=$('dialog'),sc=$('#scroll'),clone=structuredClone
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function icon(k,size=17){return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round">'+icons[k].map(([t,a])=>'<'+t+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'}
const btn=(i,title,action,label='')=>'<button title="'+esc(title)+'" aria-label="'+esc(title)+'" onclick="'+esc(action)+'">'+icon(i)+label+'</button>'
const kinds=['Field','Text','Heading','Callout','Code','List','Table'],modes=['Edit','Form builder','Preview']
let doc=clone(templates[1]),mode=0,current=0,zoom=100,focused,range,timer,notice,historyBack=[],forward=[],previous,dirty=false
const key='devshop.document.v1'
function toast(t){clearTimeout(notice);$('#toast').hidden=false;$('#toast').textContent=t;notice=setTimeout(()=>$('#toast').hidden=true,3500)}
function save(immediate=true){
 dirty=true;clearTimeout(timer)
 function commit(){
 let value=JSON.stringify(doc)
 if(previous!==value){historyBack.push(previous);if(historyBack.length>40||historyBack.reduce((a,b)=>a+b.length,0)>20000000)historyBack.shift();forward=[];previous=value}
 persist(value)}
 if(immediate)commit();else{statusText('Saving…');timer=setTimeout(commit,420)}
}
function statusText(v){$('#status').innerHTML=icon('CloudCheck')+v}
function persist(value){
 if(storeDB){
  dirty=false
  if(storeDB.draft()===value&&!storeDB.failed){dbStatus();return}
  try{storeDB.writeDraft(value).catch(e=>toast(e.message))}catch(e){dirty=true;toast(e.message)}
 }else try{localStorage.setItem(key,value);dirty=false;statusText('Browser fallback')}catch{toast('Export your draft as JSON')}
}
window.onbeforeunload=e=>{if(dirty)save();if(dirty||storeDB?.pending||storeDB?.failed)e.preventDefault()}
function step(back){save();let a=back?historyBack:forward,b=back?forward:historyBack;if(!a.length)return toast('No further changes');b.push(previous);previous=a.pop();doc=JSON.parse(previous);persist(previous);render()}
function modal(title,body){dlg.innerHTML='<h2>'+esc(title)+btn('X','Close','dlg.close()')+'</h2>'+body;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function option(i,t,s,a){return '<button class=option onclick="'+esc(a)+'">'+icon(i,22)+'<div><b>'+esc(t)+'</b><span>'+esc(s)+'</span></div></button>'}
function start(i){let d=i===-3?{...clone(doc.defaults),defaults:clone(doc.defaults)}:i===-2?{...clone(doc),name:doc.name+' copy'}:i<0?{type:'Custom document',heading:'',meta:'',name:'Untitled document',sections:[{name:'Document details',blocks:[]}]}:clone(templates[i]);replaceDoc(d,i===-1?1:0)}
function replaceDoc(d,m){
 if(!templates.some(t=>JSON.stringify(doc)===JSON.stringify(t))&&!confirm('Replace your current draft? Export it as a JSON project first if you need a separate copy.'))return
 save();doc=d;mode=m;current=0;save();dlg.close();document.body.classList.remove('toggle');render();go(0)
}
function exportsDialog(){modal('Export document','<div class=themeRow>Word &amp; PDF theme '+themePicker()+'</div>'+option('FileText','Word document','Editable .docx with headings, tables and images','dlg.close();wordExport()')+option('Printer','PDF document','Choose Save as PDF. Turn off browser headers and footers and enable background graphics.','dlg.close();printPDF()')+option('Braces','Editable project','JSON · Preserve the form layout, hints and content for import','dlg.close();download(JSON.stringify(doc),".json")')+'<p>Word and PDF omit empty hints. Keep a project file to reopen your work in Devshop.</p>')}
function download(data,ext){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:ext==='.json'?'application/json':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));a.download=doc.name.replace(/[\\/:*?"<>|]/g,'_')+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
function printPDF(){let old=mode;switchMode(2);window.onafterprint=()=>{window.onafterprint=null;switchMode(old)};Promise.all(all('article img').map(i=>i.decode().catch(()=>{}))).then(()=>setTimeout(()=>window.print(),150))}
function outline(){
 $('nav').innerHTML=doc.sections.map((s,i)=>'<button onclick="go('+i+')"><span>'+String(i+1).padStart(2,'0')+'</span>'+esc(s.name||'Untitled section')+(s.hidden?' · hidden':'')+'</button>').join('')
 $('#count').innerText=doc.sections.length
 $('#template').innerHTML=icon('LayoutTemplate',20)+esc(doc.type)+icon('ChevronDown')
 highlight()
}
function highlight(){all('nav button').forEach((b,i)=>b.classList.toggle('on',i===current))}
function go(i){current=i;highlight();if((innerWidth<=850||splitView()&&innerWidth<=1260))document.body.classList.remove('toggle');if(mode===2&&doc.sections[i].hidden)return toast('Section excluded in Form builder');if(i===0)sc.scrollTop=0;else all('#scroll section')[i]?.scrollIntoView({block:'start'})}
sc.onscroll=()=>{let top=sc.getBoundingClientRect().top+70;current=Math.max(0,all('#scroll section').findLastIndex(s=>!s.hidden&&s.getBoundingClientRect().top<=top));highlight();alignPreview()}
function switchMode(m){save();let i=current;mode=m;render();go(i)}
function scale(n){zoom=n?Math.min(170,Math.max(60,zoom+n)):100;page.style.zoom=zoom+'%';$('#rightPage').style.zoom=zoom+'%';requestAnimationFrame(alignPreview);$('#zoom').innerHTML=btn('Minus','Zoom out','scale(-10)')+'<button onclick="scale(0)">'+zoom+'%</button>'+btn('Plus','Zoom in','scale(10)')}
function rich(path,v,h,css=''){return '<div class="'+css+'" '+(!mode?'contenteditable="true" data-path="'+path+'" data-hint="'+esc(h)+'"':'')+'>'+v+'</div>'}
function block(b,i,j){
 let p='sections.'+i+'.blocks.'+j, a=i+','+j
 if(mode===1)return builderBlock(b,i,j,p,a)
 if(b.kind==='Table')return tableMarkup(b,i,j,p)
 return contentBlock(b,i,j,p)
}
function input(p,v,h){return '<input data-path="'+p+'" value="'+esc(v)+'" placeholder="'+esc(h)+'" aria-label="'+esc(h)+'">'}
function controls(a){return '<div class="moveGroup">'+['ArrowUp','ArrowDown','Copy','Trash2'].map((k,n)=>btn(k,['Move up','Move down','Duplicate','Remove'][n],'modify('+n+','+a+')')).join('')+'</div>'}
function render(){
 closePalette()
 focused=range=null;current=Math.min(current,doc.sections.length-1);outline();$('#filename').value=doc.name

 toolbar();if(!mode)extraTools();page.className=['edit','build','preview'][mode]
 page.innerHTML=mode===2?outputHTML():mode===1?builderHTML():coverHTML(false)+
 doc.sections.map((s,i)=>'<section><h2>'+esc(s.name)+(s.hidden?' · Excluded from exports':'')+'</h2>'+sectionIntro(s,i)+'<div class="'+gridClass(s)+'">'+blocksMarkup(s,i)+'</div></section>').join('')
 decorate();addEditors();printLayout();layout()
}
function modify(n,i,j){let sec=j===undefined,a=sec?doc.sections:doc.sections[i].blocks,k=sec?i:j
 if(n<2){let to=k+(n?1:-1);if(!a[to])return;a.splice(to,0,...a.splice(k,1));if(sec)i=to}
 if(n===2)a.splice(k+1,0,clone(a[k]))
 if(n===3){if(sec&&a.length===1)return toast('Keep at least one section');if(!confirm('Remove this '+(sec?'section and its contents':'block')+'?'))return;a.splice(k,1)}
 save();render();if(sec)go(Math.min(i,a.length-1))
}
function addSection(){createItem({name:'',blocks:[]},null)}
function make(k){return k==='Table'?{kind:k,rows:[['Column 1','Column 2','Column 3'],['','',''],['','','']]}:{kind:k,label:'New field',hint:'',html:''}}
function insert(i,k,at){createItem(make(k),i,at)}
function changeType(i,j,k){let a=doc.sections[i].blocks,b=a[j];if([b.kind,k].includes('Table')){if(confirm('Replace this block and its contents?'))a[j]=make(k)}else{b.kind=k;b.label??='New field'}save();render()}
function update(el){let path=el.dataset.path.split('.'),key=path.pop(),obj=path.reduce((a,k)=>a[k],doc);obj[key]=el.tagName==='INPUT'?el.value:el.innerHTML;if(key==='name'||key==='type')outline();schedulePreview(el);save(false)}
page.oninput=e=>{if(e.target.dataset.path)update(e.target)}
function rememberField(){
 const sel=getSelection()
 if(!sel.rangeCount)return
 const n=sel.anchorNode
 const el=(n?.nodeType===1?n:n?.parentElement)?.closest('[contenteditable=true]')
 if(!el||!page.contains(el)||!el.contains(sel.focusNode))return
 focused=el;range=sel.getRangeAt(0).cloneRange()
 syncButtons()
}
function syncButtons(){
 for(const button of all('[data-cmd]')){
   let down=document.queryCommandState(button.dataset.cmd)
   button.classList.toggle('pressed',down)
   button.setAttribute('aria-pressed',down)
 }
}
page.addEventListener('focusin',e=>{
 let el=e.target.closest('[contenteditable=true]')
 if(el&&el!==focused){focused=el;range=null}
})
page.addEventListener('keydown',fieldKeys,true)
document.addEventListener('selectionchange',rememberField)
$('#tools').addEventListener('pointerdown',e=>{
 rememberField()
 if(e.target.closest('button'))e.preventDefault()
})
function restore(){
 if(!focused?.isConnected){toast('Click inside a text field first');return false}
 let sel=getSelection()
 if(document.activeElement===focused&&sel.rangeCount&&focused.contains(sel.anchorNode)&&focused.contains(sel.focusNode))return true
 let saved=range?.cloneRange()
 focused.focus({preventScroll:true})
 if(saved&&focused.contains(saved.commonAncestorContainer)){
   sel.removeAllRanges();sel.addRange(saved)
 }
 return true
}
function cmd(k,v){
 if(!restore())return
 document.execCommand(k,false,v)
 update(focused);rememberField();syncButtons()
}
function safeURL(v){return /^(https?:\/\/|mailto:)/i.test(v)}
function link(){
 if(!restore())return
 rememberField()
 const el=focused, saved=range?.cloneRange()
 if(!saved||!el.contains(saved.commonAncestorContainer))return toast('Select text inside one field.')
 const node=saved.startContainer
 const hits=saved.collapsed
   ? [(node.nodeType===1?node:node.parentElement)?.closest('a[href]')].filter(Boolean)
   : [...el.querySelectorAll('a[href]')].filter(a=>saved.intersectsNode(a))
 const existing=hits.length===1?hits[0]:null
 const multiple=hits.length>1
 const addText=!existing&&!multiple&&saved.collapsed
 modal(multiple?'Remove links':existing?'Edit link':'Insert link',
   '<form id="linkForm">'+(multiple?'<p>Remove all '+hits.length+' links in the selection and keep their text and formatting?</p>':
   (addText?'<label>Display text<input name="caption" placeholder="Use the URL as text"></label>':'')+
   '<label>Link URL<input name="address" type="text" inputmode="url" autocomplete="off" required placeholder="https://example.com" value="'+esc(existing?.getAttribute('href')||'')+'"></label>')+
   '<div class="row" style="flex-wrap:wrap">'+(hits.length?'<button type="button" id="unlink" style="color:#b0241a">'+icon('Link')+'Unlink</button>':'')+
   '<span class="grow"></span><button type="button" id="cancelLink">Cancel</button>'+
   (multiple?'':'<button class="primary" type="submit">'+(existing?'Save changes':'Insert link')+'</button>')+'</div></form>')
 const form=dlg.querySelector('form'),url=form.elements.address
 function resume(){
   dlg.close()
   if(!el.isConnected||!el.contains(saved.commonAncestorContainer))return false
   el.focus({preventScroll:true})
   const sel=getSelection()
   sel.removeAllRanges();sel.addRange(saved)
   rememberField()
   return true
 }
 form.querySelector('#cancelLink').onclick=()=>dlg.close()
 if(hits.length)form.querySelector('#unlink').onclick=()=>{
   if(!resume())return
   save()
   const end=document.createRange()
   end.setStartAfter(hits[hits.length-1]);end.collapse(true)
   for(const anchor of hits)anchor.replaceWith(...anchor.childNodes)
   const sel=getSelection()
   sel.removeAllRanges();sel.addRange(end)
   update(el);save();rememberField()
 }
 form.onsubmit=e=>{
   e.preventDefault()
   if(!url)return
   const value=url.value.trim()
   try{
     if(!safeURL(value)||!new URL(value).pathname||/^mailto:\s*$/i.test(value))throw Error()
   }catch{
     url.setCustomValidity('Enter a valid https://, http:// or mailto: address.')
     url.reportValidity();return
   }
   if(!resume())return
   save()
   if(existing){existing.setAttribute('href',value);update(el)}
   else if(addText)cmd('insertHTML','<a href="'+esc(value)+'">'+esc(form.elements.caption.value.trim()||value)+'</a>')
   else cmd('createLink',value)
   save()
 }
 if(url){url.oninput=()=>url.setCustomValidity('');url.focus();url.select()}
}
function toolbar(){
 let h=btn('Undo2','Undo','step(true)')+btn('Redo2','Redo','step(false)')
 $('#tools').innerHTML=mode===2?'':mode===1?h+'<i></i> Use Include to control what appears in preview and exports.':h+'<i></i><select aria-label="Text size" onchange="cmd(\'fontSize\',this.value);this.value=3">'+['Tiny','Small','Normal','Large','Heading','Title','Display'].map((s,i)=>'<option value="'+(i+1)+'" '+(i===2?'selected':'')+'>'+s+'</option>').join('')+'</select><i></i>'+Object.entries({Bold:'bold',Italic:'italic',Underline:'underline',Strikethrough:'strikeThrough',Baseline:'foreColor',Highlighter:'hiliteColor',AlignLeft:'justifyLeft',AlignCenter:'justifyCenter',AlignRight:'justifyRight',List:'insertUnorderedList',ListOrdered:'insertOrderedList'}).map(([k,v],i)=>([6,9].includes(i)?'<i></i>':'')+btn(k,k==='Baseline'?'Text color':k,v.endsWith('Color')?'tint("'+v+'")':'cmd("'+v+'")').replace('<button','<button data-cmd="'+v+'"')).join('')+'<i></i>'+btn('Link','Link','link()')+btn('Image','Insert image','if(restore())photo.click()')+btn('Table2','Insert table','addTable()')+'<select class="case" title="Change case" aria-label="Change case" onchange="caseChange(this.value);this.value=this.options[0].value"><option value="">Aa</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="sentence">Sentence case</option><option value="title">Title Case</option><option value="toggle">tOGGLE cASE</option></select>'+btn('Eraser','Clear formatting','cmd("removeFormat")')
}
function addTable(){let p=focused?.dataset.path.split('.');insert(p?.[0]==='sections'?+p[1]:current,'Table',p?.[3]?+p[3]+1:undefined)}
$('#tools').onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()}
page.onclick=e=>{if(!mode&&e.target.tagName==='IMG')imageOptions(e.target)}
async function imageFile(file){if(!file)return;try{let im=await createImageBitmap(file),c=document.createElement('canvas'),ratio=Math.min(1,1400/Math.max(im.width,im.height));c.width=im.width*ratio;c.height=im.height*ratio;let g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);let before=new Set(focused.querySelectorAll('img'));cmd('insertHTML','<img width="'+Math.min(480,c.width)+'" src="'+c.toDataURL('image/jpeg',.88)+'">');let inserted=[...focused.querySelectorAll('img')].find(x=>!before.has(x));if(inserted){await inserted.decode();imageOptions(inserted)}}catch{toast('Cannot read image')}}
photo.onchange=()=>{imageFile(photo.files[0]);photo.value=''}
page.ondragover=e=>e.preventDefault();page.ondrop=e=>e.preventDefault()
function clean(html){
 const tmp=document.createElement('template');tmp.innerHTML=String(html||'')
 function walk(node){
 if(node.nodeType===3)return esc(node.data)
 if(node.nodeType!==1)return ''
 let t=node.tagName.toLowerCase(),v=[...node.childNodes].map(walk).join('')
 if(t==='img'&&/^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i.test(node.getAttribute('src')))return safeImage(node)
 if(!'b strong i em u strike s br div p ul li ol span a font sub sup h1 h2 h3 pre blockquote'.split(' ').includes(t))return v
 let attrs=''
 if(t==='a'&&safeURL(node.getAttribute('href')))attrs+=' href="'+esc(node.getAttribute('href'))+'"'
 if(t==='font')for(let a of ['color','size','face'])if(node.hasAttribute(a))attrs+=' '+a+'="'+esc(node.getAttribute(a))+'"'
 let style=document.createElement('span').style
 for(let k of ['color','backgroundColor','fontWeight','fontStyle','textDecoration','textAlign','fontSize','marginLeft','fontFamily'])if(node.style?.[k])style[k]=node.style[k]
 return '<'+t+attrs+(style.cssText?' style="'+esc(style.cssText)+'"':'')+'>'+v+(t==='br'?'':'</'+t+'>')
 }
 return [...tmp.content.childNodes].map(walk).join('')
}
page.onpaste=e=>{if(!e.target.isContentEditable)return;e.preventDefault();let c=e.clipboardData;if(c.files.length)return imageFile(c.files[0]);let h=c.getData('text/html');if(h)cmd('insertHTML',clean(h));else cmd('insertText',c.getData('text/plain'))}
function readProject(value){
 let d=JSON.parse(value)
 if(!d.sections?.length||typeof d.type!=='string'||typeof d.name!=='string')throw Error()
 for(const k of ['header','footer'])if(d[k]?.html)d[k].html=clean(d[k].html)
 d.heading=clean(d.heading);d.meta=clean(d.meta)
 for(let s of d.sections){if(typeof s.name!=='string'||!Array.isArray(s.blocks))throw Error()
 if(s.introText!=null)s.introText=clean(s.introText)
 if(s.defaultValue!=null)s.defaultValue=clean(s.defaultValue)
 for(let b of s.blocks){
 if(b.defaultValue!=null)b.defaultValue=clean(b.defaultValue)
 if(!kinds.includes(b.kind))throw Error()
 if(b.kind==='Table'){if(!b.rows?.[0]?.length)throw Error();b.rows=b.rows.map(r=>{if(r.length!==b.rows[0].length)throw Error();return r.map(clean)})
 if(b.cells)b.cells=b.rows.map((r,i)=>r.map((_,j)=>{let x=b.cells[i]?.[j];if(!x||typeof x!=='object')return {};if(x.defaultValue!=null)x.defaultValue=clean(x.defaultValue);return x}))}
 else b.html=clean(b.html)}}
 if(d.defaults){let base=d.defaults;delete base.defaults;d.defaults=readProject(JSON.stringify(base))}
 return d
}
pick.onchange=async()=>{try{replaceDoc(readProject(await pick.files[0].text()),0)}catch{toast('Choose a valid Devshop JSON project.')}pick.value=''}
try{let v=localStorage.getItem(key);if(v)doc=readProject(v);statusText(v?'Saved locally':'Autosave on')}catch{statusText('Local draft unavailable')}
previous=JSON.stringify(doc)
for(let [id,k] of Object.entries({menu:'PanelLeft',fresh:'Plus',load:'Upload',export:'Download'})){let b=$('#'+id);b.title=b.textContent||'Toggle outline';b.innerHTML=icon(k)+b.innerHTML}
$('#export').innerHTML+=icon('ChevronDown',14)
document.addEventListener('pointerdown',e=>{if((innerWidth<=850||splitView()&&innerWidth<=1260)&&document.body.classList.contains('toggle')&&!e.target.closest('aside,#menu'))document.body.classList.remove('toggle')})
document.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();download(JSON.stringify(doc),'.json')}}
boot()
