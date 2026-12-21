tones.Important=['0E6B68','E2F1F0']
const clientTheme=d=>d.theme==='client'
const isCover=(d,i)=>d.story&&i===0&&d.sections[0].cover===true
function pageLabels(d){
 let values={}
 for(let s of d.sections)if(!s.hidden&&s.cover){
  let mask=included(s.blocks)
  s.blocks.forEach((b,i)=>{if(mask[i]&&b.kind==='Field'){
   let t=document.createElement('template');t.innerHTML=b.html
   values[b.label]=t.content.textContent.trim()
  }})
 }
 return [[values['Story / task number'],d.type].filter(Boolean).join(' · '),[d.story?'Confidential':'',values['Prepared for (client)']].filter(Boolean).join(' · ')]
}
templates[0].sections[0].cover=true
function themePicker(){
 return '<select aria-label="Document theme" title="Document theme for Word and PDF" onchange="chooseTheme(this.value)"><option value="studio">Studio</option><option value="client" '+(clientTheme(doc)?'selected':'')+'>Client copy</option></select>'
}
function chooseTheme(theme){
 doc.theme=theme;save();render()
 if(dlg.open)exportsDialog()
}
function decorate(){
 $('#themes').innerHTML=themePicker()
 page.classList.toggle('client',clientTheme(doc));page.classList.toggle('story',!!doc.story)
 if(mode===1)return
 const [head,foot]=pageLabels(doc)
 if(clientTheme(doc)&&mode===2){
  page.insertAdjacentHTML('afterbegin','<div class=running>'+esc(head)+'</div>')
  if(foot)page.insertAdjacentHTML('beforeend','<div class="running bottom">'+esc(foot)+'</div>')
 }
 if(doc.story){
  page.querySelector('#cover h1 div')?.setAttribute('data-hint','Story number – Story title')
  page.querySelector('.meta')?.setAttribute('data-hint','Generated date · Prepared for client')
 }
 all('article section').forEach((s,i)=>{
  if(isCover(doc,i)&&mode===2&&clientTheme(doc))s.classList.add('coverSection')
 })
}
function tableWidths(b){
 const w=b.widths
 if(!Array.isArray(w)||w.length!==b.rows[0].length||!w.every(x=>Number.isFinite(x)&&x>0&&x<50000))return b.rows[0].map(()=>100/b.rows[0].length)
 return w.map(v=>100*v/w.reduce((a,b)=>a+b,0))
}
const swatches={
 foreColor:['#1B2330','#5B6678','#0E6B68','#17703F','#1B57A8','#6339B5','#B0241A','#995000','#000000','#FFFFFF','#009B92','#39A657','#318AFF','#A54DE6','#E74459','#EF8512'],
 hiliteColor:['#FFF199','#B9F5CC','#ABEDE5','#BFDBFF','#DECEFF','#FFD0E2','#FFC4C4','#FFD5A7','#FFFF00','#80FF80','#4DE6DB','#71BEFF','#C599FF','#FF86C5','#FF8585','#FFAE59']
}
const palette=document.getElementById('palette')
let paintKind,bookmark
function closePalette(){palette.hidden=true}
function tint(k){
 if(!palette.hidden&&paintKind===k){closePalette();return}
 if(!restore())return
 rememberField();bookmark=range?.cloneRange();paintKind=k
 let anchor=document.querySelector('[data-cmd="'+k+'"]'),rect=anchor.getBoundingClientRect()
 let name=k==='foreColor'?'Text color':'Highlight color'
 palette.innerHTML='<strong>'+name+'</strong><div class=swatches>'+swatches[k].map(v=>'<button style="background:'+v+'" title="'+v+'" aria-label="'+name+' '+v+'" onclick="paint(\''+v+'\')"></button>').join('')+'</div><div class=row><input type=color title="Custom color" aria-label="Custom color" value="'+(anchor.dataset.last||swatches[k][0])+'"><button onclick="paint(palette.querySelector(\'input\').value)">Apply</button><button onclick="paint(null)">'+(k==='foreColor'?'Default':'Remove')+'</button></div>'
 palette.hidden=false
 palette.style.left=Math.max(6,Math.min(innerWidth-palette.offsetWidth-6,rect.left-15))+'px'
 palette.style.top=Math.max(6,Math.min(innerHeight-palette.offsetHeight-6,rect.bottom+7))+'px'
}
function paint(v){
 closePalette()
 let el=focused
 if(!el?.isConnected)return
 if(bookmark&&el.contains(bookmark.commonAncestorContainer)){
   el.focus({preventScroll:true});let s=getSelection()
   if(!s.rangeCount||s.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START,bookmark)!==0||s.getRangeAt(0).compareBoundaryPoints(Range.END_TO_END,bookmark)!==0){s.removeAllRanges();s.addRange(bookmark)}
 }
 const value=v||(paintKind==='foreColor'?(clientTheme(doc)?'#1B2330':'#192C42'):'transparent')
 document.execCommand('styleWithCSS',false,true)
 try{cmd(paintKind,value)}finally{document.execCommand('styleWithCSS',false,false)}
 let anchor=document.querySelector('[data-cmd="'+paintKind+'"]')
 anchor.style.setProperty('--paint',value);anchor.dataset.last=v||''
}
palette.onmousedown=e=>{if(e.target.tagName!=='INPUT')e.preventDefault()}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#palette,[data-cmd="foreColor"],[data-cmd="hiliteColor"]'))closePalette()})
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePalette()})
window.addEventListener('resize',closePalette)
function printLayout(){
 let style=document.getElementById('printLayout')
 if(!style){style=document.createElement('style');style.id='printLayout';document.head.append(style)}
 if(!clientTheme(doc)){style.textContent='';return}
 const [header,footer]=pageLabels(doc)
 const literal=s=>'"'+s.replace(/[\x00-\x1F"\\]/g,c=>'\\'+c.charCodeAt(0).toString(16)+' ')+'"'
 const format='font:9pt Calibri,Arial,sans-serif;color:#5B6678;'
 style.textContent='@page{size:A4;margin:20mm;@top-left{'+format+'content:'+literal(header)+'}@bottom-left{'+format+'content:'+literal(footer)+'}@bottom-right{'+format+'content:"Page " counter(page)}}'
}
