document.getElementById('scroll').addEventListener('focusin',()=>requestAnimationFrame(alignPreview))
// const coolColors=['3B82F6','D97706','059669','7C3AED']
// const coolColors = [ //   '3B82F6', // blue (existing) //   'D97706', // amber (existing) //   '059669', // emerald (existing) //   '7C3AED', // violet (existing) //   // new suggestions //   'DC2626', // red //   '0891B2', // cyan //   'DB2777', // pink //   '65A30D', // lime //   '4F46E5', // indigo //   'EA580C', // orange //   '0D9488', // teal //   'C026D3', // fuchsia //   '475569', // slate //   'CA8A04', // yellow-gold // ];
const coolColors=['3B82F6','3B82F6','3B82F6','3B82F6']
const accent=i=>coolColors[Math.min(i,3)]
const textBlock=(hint,kind='Text',html='')=>({kind,hint,html})
const fieldBlock=label=>({...textBlock('Enter '+label.toLowerCase(),'Field'),label})
const tableBlock=(headers,n)=>({kind:'Table',rows:[headers,...Array.from({length:n},()=>headers.map(()=>''))]})
const bullets=()=>textBlock('Add a point','List','<ul><li><br></li><li><br></li><li><br></li></ul>')
const noteBlock=(tone,hint)=>({...textBlock(hint,'Callout'),tone})
templates.splice(2,0,{
 type:'Cool · Topic guide',theme:'cool',name:'Untitled topic guide',heading:'',meta:'',
 sections:['1. Overview','2. Comparison','3. Decision','Summary'].map((name,i)=>({name,blocks:[
 noteBlock(['Info','Warning','Success','Tip'][i],'In one line — summarise the topic'),
 textBlock('What should the reader understand?'),{...textBlock('Topic','Heading'),level:2},bullets(),
 tableBlock(['Option','Key point','Example'],2),textBlock('Add a note about the table'),
 noteBlock('Warning','Heads-up'),noteBlock('Info','Remember')
 ]}))
},{
 type:'Internal · Client case study',theme:'internal',name:'Untitled case study',heading:'',meta:'',hideType:true,caseStudy:true,
 footer:{kind:'text',align:'left',text:'Confidential · Internal use only',number:true},
 sections:[
 {name:'Client information',intro:true,blocks:['Tagline','Practice','Practice head'].map(fieldBlock)},
 {name:'At a glance | Key numbers',blocks:[{...tableBlock(['','','',''],1),numbers:true}]},
 ...['1. About the Client','2. Problem Statement','3. Insight Solution and Approach','4. Outcomes and Business Value'].map((name,i)=>({name,blocks:[textBlock(['Describe the client and industry.','Describe the challenge and business impact.','Explain the solution and approach.','Summarise measurable outcomes.'][i]),bullets(),...(i===3?[{...textBlock('Outcome Metrics','Heading','Outcome Metrics'),level:2},tableBlock(['Metric','Verified result','Period / evidence source'],4)]:[])]})),
 {name:'5. Client Feedback / Recognition',hidden:true,blocks:[bullets()]}
 ]})
let split=true,frame=0
function splitView(){return split&&mode===0}
function layout(){
 document.body.classList.toggle('dual',splitView())
 renderMaterial()
 $('#rightPage').style.zoom=zoom+'%'
 if(splitView())drawLive()
 else $('#rightPage').replaceChildren()
}
function toggleSplit(){split=!split;layout()}
function coverHTML(preview){
 let parts=[]
 if(!preview||!doc.hideType)parts.push('<small>'+esc(doc.type.toUpperCase())+'</small>')
 if(!preview||(!doc.hideHeading&&doc.heading))parts.push('<h1>'+rich('heading',doc.heading,doc.caseStudy?'Client name':'Document title')+'</h1>')
 if(!preview||(!doc.hideMeta&&doc.meta))parts.push(rich('meta',doc.meta,'Reference number · Account · Date','meta'))
 return parts.length?'<div class="cover" '+(preview?'':'id="cover"')+'>'+parts.join('')+'</div>':''
}
function outputHTML(){
 const before=mode
 try{
   mode=2
   return bandHTML('header')+coverHTML(true)+doc.sections.map((s,i)=>{
     if(s.hidden)return '<section hidden></section>'
     const intro=s.intro&&doc.caseStudy
     return '<section style="--accent:#'+accent(i)+'" class="'+(intro?'intro':isCover(doc,i)&&clientTheme(doc)?'coverSection':'')+'">'+
     (intro?'':'<h2>'+esc(s.name)+'</h2>')+sectionIntro(s,i)+'<div class="'+gridClass(s)+'">'+blocksMarkup(s,i)+'</div></section>'
   }).join('')+bandHTML('footer')
 }finally{mode=before}
}
function themeClasses(){return (['client','cool','internal'].includes(doc.theme)?' '+doc.theme:'')+(doc.story?' story':'')}
function drawLive(){
 if(!splitView())return
 let target=$('#rightPage')
 target.className='preview'+themeClasses()
 target.innerHTML=outputHTML();applyPreview(target)
 alignPreview()
}
const changed=new Set()
function schedulePreview(el){
 if(!splitView())return
 const path=el.dataset.path.split('.')
 if(path[2]==='introText')return drawLive()
 changed.add(path[0]==='sections'?Number(path[1]):-1)
 if(frame)return
 frame=requestAnimationFrame(()=>{
   frame=0
   const indexes=[...changed];changed.clear()
   if(!splitView())return
   if(indexes.some(i=>i<0||!doc.sections[i]||doc.sections[i].cover))return drawLive()
   let prev=mode
   try{
     mode=2
     let dest=$('#rightPage').querySelectorAll('section')
     for(let i of indexes){
      let grid=dest[i]?.querySelector('.grid')
      if(grid)grid.innerHTML=blocksMarkup(doc.sections[i],i)
     }
   }finally{mode=prev}
   applyPreview($('#rightPage'))
   alignPreview()
 })
}
function alignPreview(){
 if(!splitView())return
 let pane=$('#live'),source=page.querySelectorAll('section'),dest=$('#rightPage').querySelectorAll('section')
 if(!dest.length)return
 if(sc.scrollTop<3){pane.scrollTop=0;return}
 let active=document.activeElement
 if(active?.isContentEditable&&page.contains(active)){
  let parts=active.dataset.path?.split('.')||[]
  if(parts[0]==='sections'){
   const destBlock=dest[+parts[1]]?.querySelector('[data-block="'+Number(parts[3])+'"]')
   const bounds=active.getBoundingClientRect(),area=sc.getBoundingClientRect()
   if(destBlock&&destBlock.offsetHeight&&bounds.top>=area.top+28&&bounds.top<area.bottom-18){
    let target=destBlock
    if(parts[4]==='rows')target=destBlock.querySelector('tbody')?.rows[+parts[5]]||destBlock
    pane.scrollTop+=target.getBoundingClientRect().top-pane.getBoundingClientRect().top-Math.max(45,Math.min(pane.clientHeight*.65,bounds.top-area.top))
    return
   }
  }
 }
 let top=sc.getBoundingClientRect().top,anchor=top+sc.clientHeight*.26
 let match=Array.from(source).findLastIndex(s=>s.getBoundingClientRect().top<=anchor)
 if(match<0){pane.scrollTop=sc.scrollTop;return}
 let a=source[match],b=dest[match]
 if(!b||b.hidden)return
 let box=a.getBoundingClientRect(),other=b.getBoundingClientRect()
 let position=Math.min(1,Math.max(0,(anchor-box.top)/Math.max(1,box.height)))
 let offset=other.top-pane.getBoundingClientRect().top+position*other.height-pane.clientHeight*.26
 pane.scrollTop+=offset
}
function caseChange(value){
 if(!value||!restore())return
 let sel=getSelection()
 if(!sel.rangeCount||sel.isCollapsed)return toast('Select text to change its case.')
 let r=sel.getRangeAt(0)
 if(!focused.contains(r.commonAncestorContainer))return
 let walker=document.createTreeWalker(focused,NodeFilter.SHOW_TEXT),parts=[],n
 while(n=walker.nextNode()){
   if(!r.intersectsNode(n))continue
   let a=r.startContainer===n?r.startOffset:0,b=r.endContainer===n?r.endOffset:n.length
   if(b>a)parts.push({n,a,b})
 }
 if(!parts.length)return
 save()
 let start=true,word=true
 for(let part of parts){
   let {n,a,b}=part
   let v=n.data.slice(a,b).replace(/[\s\S]/gu,ch=>{
    let upper=ch.toLocaleUpperCase(),lower=ch.toLocaleLowerCase()
    let c=value==='upper'?upper:value==='lower'?lower:value==='toggle'?(ch===upper?lower:upper):value==='title'?(word?upper:lower):start?upper:lower
    if(upper!==lower)start=false
    if(/[.!?\n]/.test(ch))start=true
    word=/[\s/–—-]/.test(ch)
    return c
   })
   n.replaceData(a,b-a,v);part.end=a+v.length
 }
 let last=parts.at(-1)
 r.setStart(parts[0].n,parts[0].a);r.setEnd(last.n,last.end);sel.removeAllRanges();sel.addRange(r)
 rememberField();update(focused);save()
}
function band(d,k){
 let a=d[k],footer=k==='footer'
 if(!a||a.kind==='auto'){
  if(!clientTheme(d))return {kind:'off'}
  const labels=pageLabels(d)
  return {kind:'text',text:labels[footer?1:0],align:'left',number:footer}
 }
 if(!['text','logo'].includes(a.kind))return {kind:'off'}
 return {kind:a.kind,html:a.html||'',text:String(a.text||''),align:['left','center','right'].includes(a.align)?a.align:'left',
 side:a.side==='right'?'right':'left',number:!!a.number,
 logo:a.kind==='logo'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a.logo)?a.logo:''}
}
function bandHTML(k){
 let b=band(doc,k)
 if(b.kind==='off')return ''
 return '<div class="band '+k+'" style="text-align:'+b.align+'">'+(b.logo?'<img alt="Logo" style="order:'+(b.side==='left'?-1:2)+'" src="'+b.logo+'">':'')+'<span>'+(b.html||esc(b.text))+(b.number?(b.text?' · ':'')+'Page 1':'')+'</span></div>'
}
function bandsDialog(){
 let draft=clone({header:doc.header,footer:doc.footer})
 let select=(prop,values,chosen)=>'<select aria-label="'+prop+'" data-prop="'+prop+'">'+Object.entries(values).map(([v,l])=>'<option value="'+v+'" '+(v===chosen?'selected':'')+'>'+l+'</option>').join('')+'</select>'
 modal('Header & footer',['header','footer'].map(k=>{
 let a=draft[k]??={kind:'auto'}
 return '<fieldset data-band="'+k+'"><legend>'+k+'</legend>'+select('kind',{auto:'Theme default',off:'Off',text:'Text only',logo:'Logo and text'},a.kind)+
 '<div class=bandOptions>'+bandEditor(a,k)+''+
 '<div class=row>'+select('align',{left:'Align left',center:'Center',right:'Align right'},a.align)+'<label><input data-prop=number type=checkbox '+(a.number?'checked':'')+'> Page number</label></div>'+
 '<div class=logoOptions>'+select('side',{left:'Logo left',right:'Logo right'},a.side)+'<input type=file accept="image/png,image/jpeg,image/webp"><div class=logoView></div></div></div></fieldset>'
 }).join('')+'<div class=row><div class=grow></div><button onclick="dlg.close()">Cancel</button><button class=primary id=applyBands>Apply</button></div>')
 let loading=0
 for(let field of all('dialog fieldset')){
  let a=draft[field.dataset.band]
  bindBand(field,a)
  function refresh(){
   field.querySelector('.bandOptions').hidden=!['text','logo'].includes(a.kind)
   field.querySelector('.logoOptions').hidden=a.kind!=='logo'
   let logo=field.querySelector('.logoView');logo.replaceChildren()
   if(a.kind==='logo'&&band({header:a},'header').logo){let img=new Image();img.src=a.logo;logo.append(img)}
  }
  field.oninput=e=>{let x=e.target;if(x.dataset.prop){a[x.dataset.prop]=x.type==='checkbox'?x.checked:x.value;refresh()}}
  field.querySelector('[type=file]').onchange=async e=>{
   let file=e.target.files[0];if(!file)return
   let apply=$('#applyBands');loading++;apply.disabled=true
   try{
    let img=await createImageBitmap(file),cn=document.createElement('canvas')
    cn.width=300;cn.height=96;let ratio=Math.min(300/img.width,96/img.height),w=img.width*ratio,h=img.height*ratio
    cn.getContext('2d').drawImage(img,(300-w)/2,(96-h)/2,w,h);a.logo=cn.toDataURL();img.close();refresh()
   }catch{field.querySelector('.logoView').textContent='Choose a PNG, JPEG or WebP image.'}
   finally{apply.disabled=!!(--loading)}
  }
  refresh()
 }
 $('#applyBands').onclick=()=>{
  for(let k of ['header','footer'])if(draft[k].kind==='logo'&&!band(draft,k).logo){
   dlg.querySelector('[data-band='+k+'] .logoView').textContent='Choose a logo first.';return
  }
  Object.assign(doc,draft);dlg.close();save();render()
 }
}
