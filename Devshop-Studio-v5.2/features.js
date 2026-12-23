const fonts=['Inter','Aptos','Arial','Lucida Sans','Comic Sans MS']
function bound(v,min,max){return Math.max(min,Math.min(max,Number(v)||min))}
function lookCSS(v={}){
 const css={}
 for(const k of ['backgroundColor','color'])if(/^#[a-f0-9]{6}$/i.test(v[k]))css[k]=v[k]
 if(fonts.includes(v.fontFamily))css.fontFamily=v.fontFamily
 if(v.fontSize)css.fontSize=bound(v.fontSize,6,144)+'px'
 if(['normal','bold'].includes(v.fontWeight))css.fontWeight=v.fontWeight
 if(['left','center','right','justify'].includes(v.textAlign))css.textAlign=v.textAlign
 for(let side of ['Top','Right','Bottom','Left']){
  const b=v[side]??v.All
  if(b&&['solid','none','double','dotted','dashed','ridge','groove'].includes(b.style))css['border'+side]=bound(b.size,0,32)+'px '+b.style+' '+(/^#[a-f0-9]{6}$/i.test(b.color)?b.color:'#126e69')
 }
 return css
}
function applyPreview(root){
 function style(el,obj,section=false){
  if(!el||!obj?.look)return
  const css=lookCSS(obj.look)
  for(let [k,value] of Object.entries(css)){
   const prop=k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())
   let targets=k.startsWith('border')?[el]:k==='backgroundColor'?[el,...(section?[]:el.querySelectorAll('.Code,.label,td'))]:
    section?[el.querySelector('h2')]:[el,...el.querySelectorAll('*:not(img)')]
   for(let t of targets)if(t){
    t.style.setProperty(prop,value,'important')
    if(k==='textAlign'&&t.matches('h2,.hrow,.notice'))t.style.justifyContent=({left:'flex-start',right:'flex-end',center:'center'})[value]||'normal'
   }
  }
  if(!el.matches('td')&&Object.keys(css).some(k=>k.startsWith('border')||k==='backgroundColor'))el.style.padding='10px'
 }
 style(root.querySelector('.cover h1'),doc.titleStyle)
 style(root.querySelector('.cover small'),doc.typeStyle)
 style(root.querySelector('.cover .meta'),doc.metaStyle)
 root.querySelectorAll('section').forEach((el,i)=>{
  let s=doc.sections[i];style(el,s,true)
  style(el.querySelector('h2'),s.headingStyle)
  el.querySelectorAll('[data-block]').forEach(node=>{
   const b=s.blocks[node.dataset.block];style(node,b)
   if(b.kind==='Field'){style(node.querySelector('.label'),b.labelStyle);style(node.querySelector('.Field'),b.valueStyle)}
   if(b.kind==='Table')node.querySelectorAll('tbody tr').forEach((r,u)=>{
    r.querySelectorAll('td').forEach((td,w)=>{
     // Resolve each property independently. A local override preserves unrelated settings.
     style(td,b.columnStyles?.[w])
     style(td,b.rowStyles?.[u])
     style(td,b.cells?.[u]?.[w])
    })
   })
  })
 })
}
function fieldKeys(e){
 if(e.key!=='Tab'||e.altKey)return listKeys(e)
 if(e.ctrlKey||e.metaKey||e.isComposing||!e.target.matches('[contenteditable]'))return
 let fields=[...page.querySelectorAll('[contenteditable=true]')]
 let next=fields[fields.indexOf(e.target)+(e.shiftKey?-1:1)]
 if(next){e.preventDefault();next.focus();caretAt(next);next.scrollIntoView({block:'nearest'})}
}
function fontPicker(){return '<select aria-label="Font family"><option value="">Font family</option>'+fonts.map(f=>'<option>'+f+'</option>').join('')+'</select>'}
function extraTools(){
 let tools=$('#tools')
 tools.querySelector('select').insertAdjacentHTML('beforebegin',fontPicker())
 tools.querySelector('select').onchange=e=>{if(e.target.value)cmd('fontName',e.target.value);e.target.value=''}
 tools.insertAdjacentHTML('beforeend','<button title="Decrease indent" onclick="cmd(\'outdent\')">⇤</button><button title="Increase indent" onclick="cmd(\'indent\')">⇥</button>')
}
function bandEditor(a,k){
 return '<div class="bandTools">'+fontPicker()+'<select aria-label="Text size"><option value="">Size</option>'+[1,2,3,4,5,6,7].map(n=>'<option>'+n+'</option>').join('')+'</select>'+
 ['bold','italic','underline','strikeThrough','outdent','indent'].map((v,i)=>'<button data-action="'+v+'" title="'+v+'">'+['<b>B</b>','<i>I</i>','<u>U</u>','<s>S</s>','⇤','⇥'][i]+'</button>').join('')+
 '<input aria-label="Text color" type=color><input aria-label="Highlight" type=color value="#fff199"></div><div contenteditable="true" aria-label="'+k+' text" class="bandText">'+(a.html||esc(a.text))+'</div>'
}
function bindBand(field,a){
 const body=field.querySelector('.bandText'),tools=field.querySelector('.bandTools')
 let saved
 function remember(){let sel=getSelection();if(sel.rangeCount&&body.contains(sel.anchorNode)&&body.contains(sel.focusNode))saved=sel.getRangeAt(0).cloneRange()}
 function storeBand(){a.html=clean(body.innerHTML);a.text=body.innerText;remember()}
 body.oninput=storeBand;body.onkeyup=body.onmouseup=body.onblur=remember
 body.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))}
 body.ondrop=e=>e.preventDefault()
 tools.onmousedown=e=>{remember();if(e.target.closest('button'))e.preventDefault()}
 function run(k,v){body.focus();if(saved){let s=getSelection();s.removeAllRanges();s.addRange(saved)}document.execCommand(k,false,v);storeBand()}
 tools.querySelectorAll('button').forEach(b=>b.onclick=()=>run(b.dataset.action))
 tools.querySelectorAll('select,input').forEach((x,i)=>x.onchange=()=>{if(x.value)run(['fontName','fontSize','foreColor','hiliteColor'][i],x.value);if(i<2)x.value=''})
}
function safeImage(n){
 const out=new Image()
 out.src=n.getAttribute('src');out.width=bound(n.getAttribute('width')||360,1,4000)
 if(n.hasAttribute('height')){out.height=bound(n.getAttribute('height'),1,4000);out.style.aspectRatio=out.width+' / '+out.height}
 for(let side of ['Top','Right','Bottom','Left'])out.style['border'+side]=n.style['border'+side]
 return out.outerHTML
}
function imageOptions(img){
 const look={Width:+img.getAttribute('width')||img.width,Height:+img.getAttribute('height')||Math.round((+img.getAttribute('width')||img.width)*img.naturalHeight/img.naturalWidth)}
 for(let side of ['Top','Right','Bottom','Left']){
  let key='border'+side
  if(!img.style[key])continue
  let ctx=document.createElement('canvas').getContext('2d');ctx.fillStyle=img.style[key+'Color']
  look[side]={style:img.style[key+'Style'],size:parseFloat(img.style[key+'Width']),color:ctx.fillStyle}
 }
 if(look.Top&&['Bottom','Left','Right'].every(k=>JSON.stringify(look[k])===JSON.stringify(look.Top))){look.All=look.Top;for(let k of ['Top','Bottom','Left','Right'])delete look[k]}
 showEditor({look},'Image settings',img)
}
function saveImage(img,v){
 let field=img.closest('[contenteditable]')
 if(!v)img.remove()
 else{
  img.width=bound(v.Width,1,4000);img.height=bound(v.Height,1,4000)
  img.removeAttribute('style');img.style.aspectRatio=img.getAttribute('width')+' / '+img.getAttribute('height')
  Object.assign(img.style,lookCSS(v))
 }
 update(field);save()
}
function headerTools(i,j){
 return '<select class="headerCase" aria-label="Table header case" onchange="headerCase('+i+','+j+',this.value);this.value=\'\'">'+
 '<option value="">Header case</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option><option value="sentence">Sentence case</option><option value="toggle">tOGGLE cASE</option><option value="original">As typed</option></select>'
}
function headerCase(i,j,value){
 if(!value)return
 let b=doc.sections[i].blocks[j];b.manualCase=true;save()
 let tr=page.querySelectorAll('section')[i].querySelector('[data-block="'+j+'"] tbody tr')
 tr.style.textTransform='none'
 if(value!=='original')for(let el of tr.querySelectorAll('[contenteditable]')){
  if(!el.textContent)continue
  el.focus({preventScroll:true});getSelection().selectAllChildren(el);rememberField();caseChange(value)
 }
 getSelection().removeAllRanges();drawLive();save()
}
function rowSizes(b){return b.rows.map((_,i)=>Number(b.rowHeights?.[i])||0)}
function sizeMenu(i,j,row,n){
 let b=doc.sections[i].blocks[j]
 return '<form class="row" onsubmit="event.preventDefault();resizeAxis('+[i,j,row,n]+',this.elements.amount.value)"><label>'+(row?'Minimum height (px)':'Column width (%)')+'<input name="amount" required type="number" min="'+(row?0:1)+'" max="'+(row?1500:99)+'" step="any" value="'+(row?rowSizes(b)[n]:tableWidths(b)[n].toFixed(2))+'"></label><button class=primary>Resize</button></form>'
}
function widthsAt(w,n,x){
 if(w.length===1)return [100]
 let v=bound(x,1,99),rest=w.reduce((sum,a,i)=>sum+(i===n?0:a),0)
 return w.map((a,i)=>i===n?v:a*(100-v)/rest)
}
function resizeAxis(i,j,row,n,x){
 let b=doc.sections[i].blocks[j]
 if(row){b.rowHeights=rowSizes(b);b.rowHeights[n]=+x}else b.widths=widthsAt(tableWidths(b),n,x)
 dlg.close();save();render()
}
function grip(i,j,n,row){
 return '<span class="grip '+(row?'vertical':'horizontal')+'" title="Drag to resize" onpointerdown="dragAxis(event,'+[i,j,n,row]+')"></span>'
}
function dragAxis(e,i,j,n,row){
 e.preventDefault()
 const g=e.currentTarget,table=g.closest('table'),b=doc.sections[i].blocks[j],w=tableWidths(b),r=g.closest('tr'),h=r.offsetHeight,cols=[...table.querySelectorAll('col')].slice(1)
 g.setPointerCapture(e.pointerId)
 g.onpointermove=ev=>{
  if(row){
   b.rowHeights=rowSizes(b);b.rowHeights[n]=Math.round(bound(h+(ev.clientY-e.clientY)*100/zoom,24,1500))
   r.style.height=b.rowHeights[n]+'px'
  }else{
   let next=n===w.length-1?n-1:n+1
   if(next<0)return
   let delta=(ev.clientX-e.clientX)*10000/zoom/(table.offsetWidth-39)*(next<n?-1:1)
   b.widths=w.slice();b.widths[n]=bound(w[n]+delta,1,w[n]+w[next]-1);b.widths[next]=w[n]+w[next]-b.widths[n]
   cols.forEach((c,k)=>c.style.width=b.widths[k]+'%')
  }
  schedulePreview(table.querySelector('[contenteditable]'))
 }
 g.onlostpointercapture=()=>{g.onpointermove=null;save();drawLive()}
}

// Print the original document theme. Pencil settings belong to the on-screen preview.
window.addEventListener('beforeprint',()=>{if(mode===2)page.innerHTML=outputHTML()})
window.addEventListener('afterprint',()=>{if(mode===2)applyPreview(page)})
