// Distinct symbols for each editing target, shared by Edit and Form builder.
Object.assign(icons,{
 SectionHeading:[['path',{d:'M4 5v14m10-14v14M4 12h10m4-6h3m-3 5h3m-3 5h3'}]],
 LabelTag:[['path',{d:'M3 3h9l10 10-9 9L3 12Z'}],['circle',{cx:8,cy:8,r:1.4}]],
 FieldBox:[['rect',{x:2,y:4,width:20,height:16,rx:3}],['path',{d:'M6 9h5m-5 5h12'}]],
 CellBox:[['rect',{x:3,y:3,width:18,height:18,rx:2}],['path',{d:'M3 10h18M10 3v18'}],['rect',{x:13,y:13,width:5,height:5,fill:'currentColor',stroke:'none'}]],
 NoteBox:[['path',{d:'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4v-4H2V5a2 2 0 0 1 2-2ZM12 7v4m0 3v.1'}]],
 LetterT:[['path',{d:'M4 7V4h16v3M12 4v16m-4 0h8'}]]
})
const targetIcons={Field:'FieldBox',Text:'AlignLeft',Heading:'Heading2',Callout:'NoteBox',Code:'Braces',List:'List',Table:'Table2'}
const penIcons={headingPen:'SectionHeading',labelPen:'LabelTag',valuePen:'TextCursorInput',cellPen:'CellBox'}
function styleIcon(el,name,cls,config){
 return penIcons[cls]||targetIcons[config.layout?.kind]||(el.matches('section')?'Layers':
  name==='Template name'?'LayoutTemplate':name==='Document title'?'LetterT':'Calendar')
}
function formCell(slot,label,body){
 return '<div class="slot '+slot+'"><span class="slotName">'+label+'</span>'+body+'</div>'
}
function builderBlock(b,i,j,p,a){
 const type='<select aria-label="Block type" onchange="changeType('+a+',this.value)">'+kinds.map(k=>'<option '+(b.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select>'
 const check='<label class="include"><input type=checkbox aria-label="Include '+b.kind+'" '+(b.hidden?'':'checked')+' onchange="blockOption('+a+',\'hidden\',!this.checked)"><span>Include'+(b.kind==='Heading'?' subsection':'')+'</span></label>'
 let detail='',detailTitle='Label',hint=input(p+'.hint',b.hint,'Placeholder text')
 if(b.kind==='Field')detail=input(p+'.label',b.label,'Label')
 else if(b.kind==='Table'){
  detailTitle='Dimensions';detail='<span class="dims">'+icon('Table2',16)+b.rows.length+' rows × '+b.rows[0].length+' columns</span>';hint=''
 }else if(b.kind==='Callout'||b.kind==='Heading'){
  detailTitle=b.kind==='Callout'?'Tone':'Heading level'
  detail=choiceFor(b,i,j)
  if(b.kind==='Heading'&&b.html){
   const title=esc(plainContent(b.html).slice(0,90))
   detail='<div class="levelSetting">'+detail+'<strong title="'+title+'">'+title+'</strong></div>'
  }
 }
 return '<div class="block formGrid kind'+b.kind+'">'+
  formCell('elementType','Element',type)+formCell('elementWidth','Grid width','')+
  (detail?formCell('elementLabel',detailTitle,detail):'')+
  (hint?formCell('elementHint','Placeholder',hint):'')+
  check+'<div class="styleGroup" role="group" aria-label="Style controls"></div>'+controls(a)+'</div>'
}
function builderSection(s,i){
 const name=input('sections.'+i+'.name',s.name,'Section name')
 const add=kinds.map(k=>btn(targetIcons[k],k,'insert('+i+',"'+k+'")',k)).join('')
 return '<section class="formSection"><div class="formTitle"><span class="secNumber">'+String(i+1).padStart(2,'0')+'</span>'+name+
  '<label class="include"><input type="checkbox" '+(s.hidden?'':'checked')+' onchange="doc.sections['+i+'].hidden=!this.checked;outline();save()"> Include section</label>'+
  '<div class="styleGroup" role="group" aria-label="Section styles"></div>'+controls(i)+'</div>'+
  (s.blocks.length?'<div class="formGrid columnTitles" aria-hidden="true"><span>Element</span><span>Grid width</span><span>Label / option</span><span>Placeholder</span><span>Include</span><span>Style</span><span>Actions</span></div>':'<p class="emptySection">Choose an element below to start this section.</p>')+
  '<div class="builderRows">'+blocksMarkup(s,i)+'</div><div class="addBar"><span>＋ Add</span>'+add+'</div></section>'
}
function builderHTML(){
 return '<div class="formTop"><div class="formName"><label for="templateName">Template name</label>'+input('type',doc.type,'Template name').replace('<input ','<input id="templateName" ')+'</div>'+
  '<div class="formIncludes">'+coverSettings()+'</div><button class="bandSettings" onclick="bandsDialog()">'+icon('Rows3')+'Header &amp; footer</button></div>'+
  '<div class="formGuide"><b>Style controls</b>'+[['Layers','Section'],['SectionHeading','Heading'],['FieldBox','Field'],['LabelTag','Label'],['TextCursorInput','Value'],['Table2','Table']].map(([i,n])=>'<span>'+icon(i,16)+n+'</span>').join('')+'</div>'+
  doc.sections.map(builderSection).join('')+'<button class="primary newSection" onclick="addSection()">＋ Add section</button>'
}
