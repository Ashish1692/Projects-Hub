const gridOptions=['Auto','Full width','Half','One third','Two thirds','Quarter','Three quarters']
function widthsFor(previous){
 return previous?[...gridOptions,'Pair with previous']:gridOptions
}
function applyWidth(b,width,previous){
 if(width==='Pair with previous'&&previous){
  previous.span='Half';previous.startRow=true
  b.span='Half';delete b.startRow
 }else if(width==='Auto'){delete b.span;delete b.startRow}
 else if(b.span!==width){b.span=width;delete b.startRow}
}
function spanFor(s,b){
 const index=gridOptions.indexOf(b.span)
 if(index>0)return [0,12,6,4,8,3,9][index]
 return b.kind==='Field'&&!clientTheme(doc)&&!(doc.caseStudy&&s.intro)?6:12
}
function gridClass(s){return mode===1?'builderRows':'grid'+(s.blocks.some(b=>gridOptions.indexOf(b.span)>0)?' customGrid':'')}
function plainContent(html){
 const el=document.createElement('template')
 el.innerHTML=String(html).replace(/<br\s*\/?>/gi,'\n').replace(/<\/(p|div|li)>/gi,'\n')
 return el.content.textContent
}
function sectionIntro(s,i){
 if(mode===1||(!s.introText&&s.defaultValue==null))return ''
 return rich('sections.'+i+'.introText',s.introText||'','Section content','sectionBody box')
}
function cellGrid(b){return b.rows.map((r,u)=>r.map((_,w)=>b.cells?.[u]?.[w]||{}))}
function propStyle(o,k){
 return {get look(){return o[k]?.look},set look(v){o[k]={look:v}}}
}
function valueFor(target,prop,key='defaultValue',plain=false){
 return {target,key,plain,current:target[prop]||'',write:v=>target[prop]=v}
}
function createItem(b,i,at){
 const section=i===null,field=b.kind==='Field',table=b.kind==='Table'
 const config=table?{}:valueFor(b,section?'introText':'html')
 if(!section){config.layout=b;const blocks=doc.sections[i].blocks;config.previous=blocks[(at??blocks.length)-1]}
 if(section)config.caption='Default section content'
 config.create={
  ask:section?'Section heading':field?'Field name':null,
  label:section||field?'':undefined,
  set:v=>{if(section)b.name=v;else if(field)b.label=v},
  commit(){
   if(section){doc.sections.push(b);mode=1;i=doc.sections.length-1}
   else {let a=doc.sections[i].blocks;at??=a.length;a.splice(at,0,b)}
   document.body.classList.remove('toggle');save();render()
   let node=page.querySelectorAll('section')[i]
   if(!section)node=node.querySelectorAll(mode===1?'.block':'[data-block]')[at]
   node.scrollIntoView({block:'center'})
  }
 }
 showEditor(b,section?'Add section':'Add '+b.kind.toLowerCase(),null,config)
}
function addEditors(){
 if(mode===2)return applyPreview(page)
 function pencil(el,obj,name,config={},cls=''){
  if(!el)return
  el.classList.add('styleTarget')
  let button=document.createElement('button')
  button.className='pencil '+cls;button.title=name;button.setAttribute('aria-label',name)
  const symbol=styleIcon(el,name,cls,config)
  button.dataset.icon=symbol
  button.innerHTML=icon(symbol,cls==='cellPen'?14:16)
  if(Object.values(obj.look||{}).some(Boolean))button.classList.add('customized')
  button.onclick=()=>showEditor(obj,name,null,config)
  if(mode===1){
   const group=el.querySelector(':scope > .styleGroup,:scope > .formTitle > .styleGroup')
   group.append(button)
  }else if(el.matches('.matrix'))el.prepend(button);else el.append(button)
  return button
 }
 page.querySelectorAll('section').forEach((el,i)=>{
  const s=doc.sections[i]
  pencil(el,s,'Section · '+s.name,{...valueFor(s,'introText'),caption:'Default section content'})
  pencil(el,propStyle(s,'headingStyle'),'Section heading',{...valueFor(s,'name','defaultName',true),caption:'Default heading'},'headingPen')
  const blocks=mode===1?el.querySelectorAll('.block'):el.querySelectorAll('[data-block]')
  blocks.forEach((node,j)=>{
   const b=s.blocks[j],field=b.kind==='Field',table=b.kind==='Table'
   const config={layout:b,previous:s.blocks[j-1],...(table?{}:valueFor(b,'html'))}
   pencil(node,b,b.kind==='Heading'?'Subsection heading':field?'Field · '+b.label:b.kind,config)
   if(mode===1){
    let width=document.createElement('select');width.setAttribute('aria-label','Grid width')
    width.add(new Option('Auto width','Auto'))
    for(let x of widthsFor(config.previous).slice(1))width.add(new Option(x,x))
    width.value=b.span||'Auto'
    width.onchange=()=>{applyWidth(b,width.value,config.previous);save();render()}
    node.querySelector('.elementWidth').append(width)
   }
   if(field){
    pencil(node,propStyle(b,'labelStyle'),'Field name',{...valueFor(b,'label','defaultLabel',true),caption:'Default field name'},'labelPen')
    pencil(node,propStyle(b,'valueStyle'),'Field value',config,'valuePen')
   }
   if(table&&!mode){
    node.querySelectorAll('tbody tr').forEach((row,u)=>row.querySelectorAll('td').forEach((td,w)=>{
     const cell=b.cells?.[u]?.[w]||{}
     let button=pencil(td,cell,'Cell · Row '+(u+1)+' · Column '+(w+1),{},'cellPen')
     button.onclick=()=>{
      const data=b.cells?.[u]?.[w]||{}
      showEditor(data,button.title,null,{target:data,current:b.rows[u][w],write:v=>b.rows[u][w]=v,commit:()=>{
       b.cells=cellGrid(b);b.cells[u][w]=data
      }})
     }
    }))
   }
  })
 })
 if(!mode){
  pencil(page.querySelector('#cover h1'),propStyle(doc,'titleStyle'),'Document title')
  pencil(page.querySelector('#cover small'),propStyle(doc,'typeStyle'),'Template name')
  const meta=page.querySelector('#cover .meta')
  if(meta){let wrap=document.createElement('div');meta.before(wrap);wrap.append(meta);pencil(wrap,propStyle(doc,'metaStyle'),'Reference line')}
 }
}
