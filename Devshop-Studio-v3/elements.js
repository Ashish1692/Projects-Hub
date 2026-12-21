const tones={Info:['1463AD','EDF6FF'],Warning:['93540B','FFF6DC'],Error:['B02335','FFF0F1'],Success:['127246','EAF9F1'],Tip:['7041AC','F5F0FF'],Note:['45596C','F1F5F9']}
const tone=b=>Object.hasOwn(tones,b.tone)?b.tone:'Info'
const level=b=>[1,2,3,4,5,6].includes(+b.level)?+b.level:2
const heights=[28,24,20,17,15,13]
function included(blocks){
 let stack=[]
 return blocks.map(b=>{
   if(b.kind==='Heading'){
     while(stack.length&&stack.at(-1).level>=level(b))stack.pop()
     stack.push({level:level(b),hidden:b.hidden})
   }
   return !b.hidden&&!stack.some(h=>h.hidden)
 })
}
function blocksMarkup(s,i){
 let visible=included(s.blocks)
 return s.blocks.map((b,j)=>{
   if(mode===2&&!visible[j])return ''
   let markup=block(b,i,j)
   if(mode!==2&&!visible[j])markup=markup.replace('<div ','<div data-omitted="true" title="Excluded from output" ')
   return markup
 }).join('')
}
function settingsFor(b,i,j){
 let a=i+','+j
 let check='<label class=visibility><input type=checkbox '+(b.hidden?'':'checked')+' onchange="blockOption('+a+',\'hidden\',!this.checked)"> Include'+(b.kind==='Heading'?' subsection':'')+'</label>'
 let text=''
 if(b.kind==='Heading'&&b.html){
   const tmp=document.createElement('template');tmp.innerHTML=b.html
   text='<b class="builderHeading">'+esc(tmp.content.textContent.slice(0,70))+'</b>'
 }
 return text+check+choiceFor(b,i,j)
}
function choiceFor(b,i,j){
 let h=b.kind==='Heading'
 if(!h&&b.kind!=='Callout')return ''
 let values=h?[1,2,3,4,5,6]:Object.keys(tones)
 return '<select aria-label="'+(h?'Heading level':'Callout type')+'" onchange="blockOption('+i+','+j+',\''+(h?'level':'tone')+'\',this.value)">'+values.map(v=>'<option value="'+v+'" '+(v===(h?level(b):tone(b))?'selected':'')+'>'+(h?'H'+v:v)+'</option>').join('')+'</select>'
}
function blockOption(i,j,k,v){doc.sections[i].blocks[j][k]=v;save();render()}
function contentBlock(b,i,j,p){
 let h=b.kind==='Heading',c=b.kind==='Callout',l=b.kind==='List'
 let title=b.kind==='Field'?'<span class=label>'+esc(b.label)+'</span>':''
 let options=!mode?choiceFor(b,i,j):''
 if(c){
   let [fg,bg]=tones[tone(b)]
   if(mode===2&&!b.html)return ''
   return '<div class="wide notice" style="--fg:#'+fg+';--bg:#'+bg+'">'+(options||'<strong>'+tone(b)+'</strong>')+rich(p+'.html',b.html,b.hint||'Write here…','box Callout')+'</div>'
 }
 let val=b.html||''
 if(l){
   if(!val&&mode===2)return ''
   if(!/^\s*<(ul|ol)\b/i.test(val))val='<ul><li>'+(val||'<br>')+'</li></ul>'
   if(!mode)options='<div class=listtools>'+['Add item','Add subitem','Indent','Outdent'].map((label,n)=>'<button onmousedown="event.preventDefault()" onclick="listAction(this,'+n+')">'+label+'</button>').join('')+'</div>'
 }
 let body=rich(p+'.html',val,b.hint||'Write here…','box '+b.kind+(['owner','confidential'].includes(b.role)?' '+b.role:''))
 if(h)body='<div class=hrow>'+options+'<div role="heading" aria-level="'+level(b)+'" style="font-size:'+heights[level(b)-1]+'px">'+body+'</div></div>'
 return '<div class="'+(title?'':'wide')+'">'+title+body+(l?options:'')+'</div>'
}
function tableMarkup(b,i,j,p){
 let handle=(axis,n)=>'<button class=axis title="'+axis+' '+(n+1)+' actions" aria-label="'+axis+' '+(n+1)+' actions" onclick="axisMenu('+i+','+j+',\''+axis+'\','+n+')">'+(n+1)+' ▾</button>'
 return '<div class="wide matrix"><table '+(!mode?'style="min-width:'+(39+b.rows[0].length*96)+'px"':'')+'>'+(mode===2?'<colgroup>'+tableWidths(b).map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup>':'')+(!mode?'<thead><tr><th style="width:39px"></th>'+b.rows[0].map((v,k)=>'<th>'+handle('Column',k)+'</th>').join('')+'</tr></thead>':'')+'<tbody>'+b.rows.map((r,u)=>'<tr>'+(!mode?'<th>'+handle('Row',u)+'</th>':'')+r.map((v,w)=>'<td>'+rich(p+'.rows.'+u+'.'+w,v,u?'':'Column '+(w+1))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function axisMenu(i,j,axis,n){
 let row=axis==='Row',a=[i,j,+row,n].join(',')
 modal(axis+' '+(n+1),['Insert '+(row?'above':'left'),'Insert '+(row?'below':'right'),'Delete '+axis.toLowerCase()].map((t,k)=>option(k===2?'Trash2':'Plus',t,k===2?'Undo is available after deletion':'','axisChange('+a+','+k+')')).join(''))
}
function axisChange(i,j,row,n,k){
 dlg.close();let rows=doc.sections[i].blocks[j].rows
 if(k===2&&(row?rows.length:rows[0].length)===1)return toast('Keep at least one row and one column')
 let pos=n+(k===1?1:0)
 if(row)k===2?rows.splice(n,1):rows.splice(pos,0,rows[0].map(()=>''))
 else for(let r of rows)k===2?r.splice(n,1):r.splice(pos,0,'')
 save();render()
 let el=all('section')[i].children[1].children[j].querySelector('tbody')
 el.rows[row?Math.min(pos,rows.length-1):0].querySelectorAll('td div')[row?0:Math.min(pos,rows[0].length-1)].focus({preventScroll:true})
}
function caretAt(node){
 let r=document.createRange();r.selectNodeContents(node);r.collapse(true)
 let sel=getSelection();sel.removeAllRanges();sel.addRange(r);rememberField()
}
function listAction(button,n){
 let el=button.closest('.wide').querySelector('.List')
 let li=focused===el&&range?range.startContainer:null
 li=(li?.nodeType===1?li:li?.parentElement)?.closest('li')
 if(!el.contains(li))li=el.querySelector(':scope > ul > li:last-child,:scope > ol > li:last-child')||el.querySelector('li')
 if(!li){
   let ul=document.createElement('ul');li=document.createElement('li')
   while(el.firstChild)li.append(el.firstChild)
   ul.append(li);el.append(ul)
   if(n===0&&!li.textContent.trim()){el.focus();caretAt(li);update(el);return}
 }
 mutateList(el,li,n)
}
function mutateList(el,li,n){
 function childList(parent){
   let nested=parent.querySelector(':scope > ul,:scope > ol')
   if(!nested){nested=document.createElement(li.parentElement.tagName);parent.append(nested)}
   return nested
 }
 let old=li.parentElement
 if(n<=1){
   let next=document.createElement('li');next.innerHTML='<br>'
   if(n===0)li.after(next);else childList(li).append(next)
   li=next
 }else if(n===2){
   if(!li.previousElementSibling)return toast('Add a previous item first or use Add subitem')
   childList(li.previousElementSibling).append(li)
 }else{
   let parent=old.closest('li');if(!parent||!el.contains(parent))return toast('Already at the top level')
   parent.after(li);if(!old.children.length)old.remove()
 }
 el.focus();caretAt(li);update(el);save()
}
function listKeys(e){
 if(!e.target.classList.contains('List')||e.isComposing)return
 let node=getSelection().anchorNode,li=(node?.nodeType===1?node:node?.parentElement)?.closest('li')
 if(!li)return
 if(e.key==='Tab'){e.preventDefault();mutateList(e.target,li,e.shiftKey?3:2)}
 if(e.key==='Enter'&&!e.shiftKey&&!li.textContent&&!li.querySelector('img,ul,ol')){
   e.preventDefault();mutateList(e.target,li,0)
 }
}
function coverSettings(){
 return '<div class="row coverOptions">'+[['hideHeading','Document title'],['hideMeta','Reference line']].map(([key,label])=>'<label class="visibility"><input type="checkbox" '+(doc[key]?'':'checked')+' onchange="doc.'+key+'=!this.checked;save()"> Include '+label.toLowerCase()+'</label>').join('')+'</div>'
}
