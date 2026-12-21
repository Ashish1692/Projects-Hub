async function wordExport(){
 try{
 const D=docx,content=[],snapshot=clone(doc),client=clientTheme(snapshot),ink=client?'1B2330':'193550',teal=client?'0E6B68':'087E78',muted='5B6678'
 const [head,foot]=pageLabels(snapshot)
 const line={color:'D5DBE4',style:D.BorderStyle.SINGLE,size:4}
 const borders={top:line,left:line,bottom:line,right:line,insideHorizontal:line,insideVertical:line}
 const run=(text,options={})=>new D.TextRun({text,font:'Calibri',size:client?21:22,color:ink,...options})
 const para=(children,other={})=>new D.Paragraph({children,spacing:client?{after:80,line:276}:{after:100},...other})
 const color=v=>{let c=document.createElement('canvas').getContext('2d');c.fillStyle=v;return c.fillStyle.slice(1).toUpperCase()}
 async function convert(html,width=580,base={},settings={}){
 let el=document.createElement('div');el.innerHTML=html
 let ps=[],runs=[],alignment,bullet
 function flush(){if(runs.length)ps.push(para(runs,{alignment,bullet,...settings}));runs=[]}
 async function walk(n,fmt,link){
 if(n.nodeType===3){let r=run(n.data,link?{...fmt,color:'007E90',underline:{}}:fmt);runs.push(link?new D.ExternalHyperlink({link,children:[r]}):r);return}
 if(n.nodeType!==1)return
 let t=n.tagName,s=n.style,f={...fmt}
 if(t==='IMG'){
 await n.decode();let w=Math.min(+n.getAttribute('width')||width,width,790*n.naturalWidth/n.naturalHeight)
 runs.push(new D.ImageRun({type:n.src.startsWith('data:image/png')?'png':'jpg',data:Uint8Array.from(atob(n.src.split(',')[1]),c=>c.charCodeAt(0)),transformation:{width:w,height:w*n.naturalHeight/n.naturalWidth}}));return}
 if(t==='BR'){runs.push(new D.TextRun({break:1}));return}
 if(['STRONG','B'].includes(t)||/bold|[6-9]00/.test(s.fontWeight))f.bold=true
 if(['EM','I'].includes(t)||s.fontStyle==='italic')f.italics=true
 if(t==='U'||s.textDecoration.includes('underline'))f.underline={}
 if(['S','STRIKE'].includes(t)||s.textDecoration.includes('line-through'))f.strike=true
 if(s.color||n.color)f.color=color(s.color||n.color)
 if(s.backgroundColor){if(/transparent|rgba.*?, 0\)/.test(s.backgroundColor))delete f.shading;else f.shading={fill:color(s.backgroundColor),type:D.ShadingType.CLEAR}}
 if(t==='FONT'&&n.size)f.size=[22,14,18,22,28,36,46,56][n.size]||22
 if(s.fontSize.endsWith('px'))f.size=Math.round(parseFloat(s.fontSize)*1.5)
 let block=['DIV','P','LI','OL','UL','H1','H2','H3'].includes(t),old=alignment,ob=bullet
 if(block){flush();if(s.textAlign)alignment=s.textAlign;if(t==='LI'){let depth=-1;for(let a=n.parentElement;a&&a!==el;a=a.parentElement)if(a.matches('ol,ul'))depth++
 if(n.parentNode.tagName==='OL'){bullet=undefined;runs.push(run('    '.repeat(Math.max(0,depth))+([...n.parentNode.children].indexOf(n)+1)+'. '))}else bullet={level:Math.min(8,Math.max(0,depth))}}}
 for(let child of n.childNodes)await walk(child,f,t==='A'?n.getAttribute('href'):link)
 if(block){flush();alignment=old;bullet=ob}
 }
 await walk(el,base);flush();return ps.length?ps:[para([])]
 }
 content.push(para([run(snapshot.type.toUpperCase(),{bold:true,color:teal})]))
 if(!snapshot.hideHeading&&snapshot.heading)content.push(...await convert(snapshot.heading,580,{size:client?44:40,bold:true}))
 if(!snapshot.hideMeta&&snapshot.meta)content.push(...await convert(snapshot.meta,580,client?{size:19,color:muted}:{}))
 for(let [idx,s] of snapshot.sections.entries()){
 if(s.hidden)continue
 let mask=included(s.blocks);s.blocks=s.blocks.filter((_,i)=>mask[i])
 if(!(client&&isCover(snapshot,idx)))content.push(para([run(s.name,{bold:true,size:client?34:29,color:client?teal:ink})],{heading:D.HeadingLevel.HEADING_1,keepNext:true,spacing:{before:245,after:140},...(client?{pageBreakBefore:!!snapshot.story&&idx>0,border:{bottom:{...line,size:12,color:teal,space:4}}}:{})}))
 for(let j=0;j<s.blocks.length;j++){
 let b=s.blocks[j],field=b.kind==='Field'
 if(field||b.rows&&b.kind==='Table'){
 let rows=[]
 if(field){
 let cells=[]
 while(s.blocks[j]?.kind==='Field'){let a=s.blocks[j++];cells.push(esc(a.label),a.html)}
 j--;let stride=client?2:4;while(cells.length%stride)cells.push('');while(cells.length)rows.push(cells.splice(0,stride))
 }else rows=b.rows
 let output=[],cols=rows[0].length,weights=client?(field?[31,69]:tableWidths(b)):rows[0].map(()=>100/cols)
 for(let [i,r] of rows.entries()){
 let cells=[]
 for(let [k,v] of r.entries()){
 let header=field?k%2===0:i===0
 cells.push(new D.TableCell({children:await convert(v,Math.max(12,5.6*weights[k]-12),{bold:header,size:client?(header&&!field?16:19):20,color:client&&header?muted:ink}),shading:{fill:header?(client?'F4F6F9':'E7F2F4'):'FFFFFF'},width:{size:weights[k],type:D.WidthType.PERCENTAGE}}))}
 output.push(new D.TableRow({children:cells,tableHeader:!field&&i===0}))}
 content.push(new D.Table({rows:output,width:{size:100,type:D.WidthType.PERCENTAGE},layout:D.TableLayoutType.FIXED,columnWidths:weights.map(x=>Math.round(x*(client?96.38:93))),...(client?{borders}:{}),margins:{top:80,left:90,right:90,bottom:40}}),para([]))
 }else if(b.html){
 let fmt={},settings={},value=b.html
 if(b.kind==='Heading'){fmt={bold:true,size:client?[34,25,23,21,20,18][level(b)-1]:Math.round(heights[level(b)-1]*1.5),color:client&&[1,3].includes(level(b))?teal:ink};settings={heading:D.HeadingLevel['HEADING_'+level(b)],keepNext:true}}
 if(client&&b.role==='owner')fmt={size:19,color:muted}
 if(client&&b.role==='confidential')fmt={size:18,bold:true,color:'B0241A'}
 if(b.kind==='Code'){fmt={font:'Consolas',size:19};if(client)settings={shading:{fill:'F1F3F7'}}}
 if(b.kind==='Callout'){
 let name=tone(b),[fg,bg]=tones[name];settings={shading:{fill:bg}}
 content.push(para([run(client?name.toUpperCase():name,{bold:true,color:fg})],{...settings,keepNext:true}))
 }
 if(b.kind==='List'&&!/^\s*<(ul|ol)\b/i.test(value))value='<ul><li>'+value+'</li></ul>'
 content.push(...await convert(value,580,fmt,settings))
 }
 }}
 let page=client?{size:{width:11906,height:16838},margin:{top:1134,bottom:1134,left:1134,right:1134,header:567,footer:567}}:{margin:{top:900,bottom:900,left:1000,right:1000}}
 let small={color:muted,size:18}
 let extras=client?{headers:{default:new D.Header({children:[para([run(head,small)])]})},footers:{default:new D.Footer({children:[para([run((foot?foot+' · ':'')+'Page ',small),new D.TextRun({...small,children:[D.PageNumber.CURRENT]})])]})}}:{}
 let file=new D.Document({sections:[{properties:{page},...extras,children:content}]})
 download(await D.Packer.toBlob(file),'.docx')
 }catch(e){console.error(e);toast('Could not export Word. '+e.message)}
}
