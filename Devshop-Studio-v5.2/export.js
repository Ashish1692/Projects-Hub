async function wordExport(){
 try{
 const D=docx,content=[],snapshot=clone(doc),client=clientTheme(snapshot),internal=snapshot.theme==='internal',cool=snapshot.theme==='cool',ink=internal?'162A3A':cool?'1F2937':client?'1B2330':'193550',teal=client?'0E6B68':'087E78',muted='5B6678'
 const [head,foot]=pageLabels(snapshot)
 const line={color:internal?'000000':cool?'D1D5DB':'D5DBE4',style:D.BorderStyle.SINGLE,size:4}
 const borders={top:line,left:line,bottom:line,right:line,insideHorizontal:line,insideVertical:line}
 const run=(text,options={})=>new D.TextRun({text,font:internal?'Arial':'Calibri',size:internal?18:client?21:22,color:ink,...options})
 const para=(children,other={})=>new D.Paragraph({children,spacing:client?{after:80,line:276}:{after:100},...other})
 const color=v=>{let c=document.createElement('canvas').getContext('2d');c.fillStyle=v;return c.fillStyle.slice(1).toUpperCase()}
 async function convert(html,width=580,base={},settings={}){
 let el=document.createElement('div');el.innerHTML=html
 let ps=[],runs=[],alignment,bullet,depthIndent=0
 function flush(){if(runs.length)ps.push(para(runs,{alignment,bullet,...settings,...(depthIndent?{indent:{left:depthIndent*600}}:{})}));runs=[]}
 async function walk(n,fmt,link){
 if(n.nodeType===3){let r=run(n.data,link?{...fmt,color:'007E90',underline:{}}:fmt);runs.push(link?new D.ExternalHyperlink({link,children:[r]}):r);return}
 if(n.nodeType!==1)return
 let t=n.tagName,s=n.style,f={...fmt}
 if(n.face||s.fontFamily)f.font=(n.face||s.fontFamily).replace(/["']/g,'')
 if(t==='IMG'){
 await n.decode();let ratio=+n.getAttribute('height')/Number(n.getAttribute('width'))||n.naturalHeight/n.naturalWidth,w=Math.min(+n.getAttribute('width')||width,width,790/ratio)
 runs.push(new D.ImageRun({type:n.src.startsWith('data:image/png')?'png':'jpg',data:Uint8Array.from(atob(n.src.split(',')[1]),c=>c.charCodeAt(0)),transformation:{width:w,height:w*ratio}}));return}
 if(t==='BR'){runs.push(new D.TextRun({break:1}));return}
 if(['STRONG','B'].includes(t)||/bold|[6-9]00/.test(s.fontWeight))f.bold=true
 if(['EM','I'].includes(t)||s.fontStyle==='italic')f.italics=true
 if(t==='U'||s.textDecoration.includes('underline'))f.underline={}
 if(['S','STRIKE'].includes(t)||s.textDecoration.includes('line-through'))f.strike=true
 if(s.color||n.color)f.color=color(s.color||n.color)
 if(s.backgroundColor){if(/transparent|rgba.*?, 0\)/.test(s.backgroundColor))delete f.shading;else f.shading={fill:color(s.backgroundColor),type:D.ShadingType.CLEAR}}
 if(t==='FONT'&&n.size)f.size=[22,14,18,22,28,36,46,56][n.size]||22
 if(s.fontSize.endsWith('px'))f.size=Math.round(parseFloat(s.fontSize)*1.5)
 let block=['DIV','BLOCKQUOTE','P','LI','OL','UL','H1','H2','H3'].includes(t),old=alignment,ob=bullet
 if(block){flush();if(t==='BLOCKQUOTE')depthIndent++;if(s.textAlign)alignment=s.textAlign;if(t==='LI'){let depth=-1;for(let a=n.parentElement;a&&a!==el;a=a.parentElement)if(a.matches('ol,ul'))depth++
 if(n.parentNode.tagName==='OL'){bullet=undefined;runs.push(run('    '.repeat(Math.max(0,depth))+([...n.parentNode.children].indexOf(n)+1)+'. '))}else bullet={level:Math.min(8,Math.max(0,depth))}}}
 for(let child of n.childNodes)await walk(child,f,t==='A'?n.getAttribute('href'):link)
 if(block){flush();if(t==='BLOCKQUOTE')depthIndent--;alignment=old;bullet=ob}
 }
 await walk(el,base);flush();return ps.length?ps:[para([])]
 }
 if(!snapshot.hideType)content.push(para([run(snapshot.type.toUpperCase(),{bold:true,color:teal})]))
 if(!snapshot.hideHeading&&snapshot.heading)content.push(...await convert(snapshot.heading,580,{size:internal?36:client?44:40,bold:true,...(internal?{allCaps:true,color:'D4008E'}:{})},internal?{alignment:'center'}:{}))
 if(!snapshot.hideMeta&&snapshot.meta)content.push(...await convert(snapshot.meta,580,client?{size:19,color:muted}:{}))
 for(let [idx,s] of snapshot.sections.entries()){
 if(s.hidden)continue
 let mask=included(s.blocks);s.blocks=s.blocks.filter((_,i)=>mask[i])
 if(s.intro&&snapshot.caseStudy){
  for(let a of s.blocks){
   if(a.kind==='Field'&&a.html)content.push(...await convert(esc(a.label)+'  '+a.html,580,{size:18,bold:true},{alignment:'center'}))
  }
  s.blocks=s.blocks.filter(a=>a.kind!=='Field')
 }
 const sectionColor=internal?'D30E8C':cool?accent(idx):client?teal:ink
 if(!(s.intro&&snapshot.caseStudy)&&!(client&&isCover(snapshot,idx)))content.push(para([run(s.name,{bold:true,size:internal?40:client?34:29,color:sectionColor})],{heading:D.HeadingLevel.HEADING_1,keepNext:true,spacing:{before:240,after:internal?100:140},...(cool?{border:{bottom:{...line,color:sectionColor,size:12,space:4}}}:{}),...(client?{pageBreakBefore:!!snapshot.story&&idx>0,border:{bottom:{...line,size:12,color:teal,space:4}}}:{})}))
 if(s.introText)content.push(...await convert(s.introText))
 for(let j=0;j<s.blocks.length;j++){
 let b=s.blocks[j],field=b.kind==='Field'
 if(field||b.rows&&b.kind==='Table'){
 let rows=[]
 if(field){
 let cells=[]
 while(s.blocks[j]?.kind==='Field'){let a=s.blocks[j++];cells.push(esc(a.label),a.html)}
 j--;let stride=client?2:4;while(cells.length%stride)cells.push('');while(cells.length)rows.push(cells.splice(0,stride))
 }else rows=b.rows
 let output=[],cols=rows[0].length,weights=field?(client?[31,69]:rows[0].map(()=>100/cols)):tableWidths(b)
 for(let [i,r] of rows.entries()){
 let cells=[]
 for(let [k,v] of r.entries()){
 let header=field?k%2===0:i===0
 cells.push(new D.TableCell({children:await convert(v,Math.max(12,5.6*weights[k]-12),{bold:header,size:internal?18:client?(header&&!field?16:19):20,color:cool&&header?'FFFFFF':client&&header?muted:ink},b.numbers?{alignment:'center'}:{}),shading:{fill:header?(internal?'F7E4F1':cool?sectionColor:client?'F4F6F9':'E7F2F4'):'FFFFFF'},width:{size:weights[k],type:D.WidthType.PERCENTAGE}}))}
 output.push(new D.TableRow({children:cells,tableHeader:!field&&i===0,...(!field&&+b.rowHeights?.[i]>0?{height:{value:bound(b.rowHeights[i],1,1500)*15,rule:D.HeightRule.ATLEAST}}:{})}))}
 content.push(new D.Table({rows:output,width:{size:100,type:D.WidthType.PERCENTAGE},layout:D.TableLayoutType.FIXED,columnWidths:weights.map(x=>Math.round(x*(client?96.38:93))),...((internal||cool||client)?{borders}:{}),margins:{top:80,left:90,right:90,bottom:40}}),para([]))
 }else if(b.html){
 let fmt={},settings={},value=b.html
 if(b.kind==='Heading'){fmt={bold:true,size:internal?32:client?[34,25,23,21,20,18][level(b)-1]:Math.round(heights[level(b)-1]*1.5),color:internal?'582873':cool?sectionColor:client&&[1,3].includes(level(b))?teal:ink};settings={heading:D.HeadingLevel['HEADING_'+level(b)],keepNext:true}}
 if(internal&&b.kind==='Text'){fmt={size:18,color:'585C63'};settings={spacing:{after:100}}}
 if(internal&&b.kind==='List')settings={spacing:{after:0},indent:{left:346,hanging:346}}
 if(client&&b.role==='owner')fmt={size:19,color:muted}
 if(client&&b.role==='confidential')fmt={size:18,bold:true,color:'B0241A'}
 if(b.kind==='Code'){fmt={font:'Consolas',size:19};if(client)settings={shading:{fill:'F1F3F7'}}}
 if(b.kind==='Callout'){
 let name=cool&&j===0?'IN ONE LINE':tone(b),[fg,bg]=cool&&j===0?[sectionColor,['DBEAFE','FEF3C7','D1FAE5','EDE9FE'][Math.min(idx,3)]]:tones[name];settings={shading:{fill:bg}}
 content.push(para([run(client?name.toUpperCase():name,{bold:true,color:fg})],{...settings,keepNext:true}))
 }
 if(b.kind==='List'&&!/^\s*<(ul|ol)\b/i.test(value))value='<ul><li>'+value+'</li></ul>'
 content.push(...await convert(value,580,fmt,settings))
 }
 }}
 let page={size:{width:11906,height:16838},margin:{top:1134,bottom:1134,left:1134,right:1134,header:425,footer:425}}
 const extras={}
 for(let k of ['header','footer']){
  const cfg=band(snapshot,k)
  if(cfg.kind==='off')continue
  const small={color:internal?'7F7F7F':muted,size:internal&&k==='footer'?13:18}
  const runs=[]
  let parts=await convert((cfg.html||esc(cfg.text))+(cfg.number&&cfg.text?' · ':''),580,small,{alignment:cfg.align,spacing:{before:0,after:0}})
  if(cfg.number)runs.push(new D.TextRun({...small,children:['Page ',D.PageNumber.CURRENT]}))
  if(runs.length)parts.at(-1).addChildElement(runs[0]);let body
  if(cfg.logo){
   let logo=new D.ImageRun({type:'png',data:Uint8Array.from(atob(cfg.logo.split(',')[1]),c=>c.charCodeAt(0)),transformation:{width:90,height:29}})
   let nil={style:D.BorderStyle.NONE,size:0,color:'FFFFFF'}
   let cells=[new D.TableCell({children:[para([logo],{spacing:{after:0}})],width:{size:18,type:D.WidthType.PERCENTAGE}}),new D.TableCell({children:parts,verticalAlign:D.VerticalAlign.CENTER,width:{size:82,type:D.WidthType.PERCENTAGE}})]
   if(cfg.side==='right')cells.reverse()
   body=new D.Table({width:{size:100,type:D.WidthType.PERCENTAGE},borders:{top:nil,left:nil,bottom:nil,right:nil,insideHorizontal:nil,insideVertical:nil},rows:[new D.TableRow({children:cells})]})
  }
  extras[k+'s']={default:k==='header'?new D.Header({children:body?[body]:parts}):new D.Footer({children:body?[body]:parts})}
 }
 let file=new D.Document({sections:[{properties:{page},...extras,children:content}]})
 download(await D.Packer.toBlob(file),'.docx')
 }catch(e){console.error(e);toast('Could not export Word. '+e.message)}
}
