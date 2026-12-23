import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ThemeProvider,createTheme,Button,ToggleButton,ToggleButtonGroup,FormControlLabel,Switch,Dialog,DialogTitle,DialogContent,DialogActions,Stack,TextField,MenuItem,Typography,Box} from '@mui/material'
const theme=createTheme({palette:{primary:{main:'#08756e'}},typography:{fontFamily:'Inter, Arial, sans-serif',button:{textTransform:'none',fontWeight:600}},shape:{borderRadius:9},components:{MuiButton:{defaultProps:{disableElevation:true}}}})
const bar=createRoot(document.querySelector('#bar'))
const host=document.createElement('div')
document.body.append(host)
const panel=createRoot(host)
const close=()=>panel.render(null)
window.renderMaterial=()=>bar.render(<ThemeProvider theme={theme}>
<ToggleButtonGroup id="modes" size="small" color="primary" exclusive value={mode} onChange={(_,n)=>n!=null&&switchMode(n)}>
{modes.map((m,i)=><ToggleButton key={m} value={i}><span dangerouslySetInnerHTML={{__html:icon(['SquarePen','SlidersHorizontal','Eye'][i],16)}}/>{m}</ToggleButton>)}
</ToggleButtonGroup>
{!mode&&<Button id="split" aria-pressed={split} onClick={toggleSplit} title="Toggle live preview">Live</Button>}
<Button id="bands" onClick={bandsDialog}>Header &amp; footer</Button>
<Button id="saveTemplate" onClick={saveTemplate}>Save template</Button>
<Button id="dataBtn" onClick={()=>dataPanel()}>Data</Button>
</ThemeProvider>)
function Pick({label,value,options,change}){
return <TextField select fullWidth size="small" label={label} value={value||''} onChange={e=>change(e.target.value)}>
{options.map(x=><MenuItem key={x} value={x}>{x||'Theme'}</MenuItem>)}</TextField>
}
function Color({label,value,change}){
return <Stack direction="row" alignItems="center" gap={1} flex={1}>
<label style={{display:'flex',alignItems:'center',gap:8,fontSize:13}}><input aria-label={label} type="color" value={value||'#126e69'} onChange={e=>change(e.target.value)} style={{width:36,height:32,border:'1px solid #cad7de',borderRadius:6,background:'white'}}/>{label}</label>
<Button size="small" sx={{minWidth:0}} title={'Reset '+label} onClick={()=>change('')}>{value?'×':'Auto'}</Button></Stack>
}
function Editor({item,name,image,config={}}){
 const {target,key='defaultValue',current='',plain=false,layout,create}=config
 const [value,setValue]=useState(target?.[key])
 const [fill,setFill]=useState(!current||current===target?.[key])
 const [width,setWidth]=useState(layout?.span||'Auto')
 const [label,setLabel]=useState(create?.label||'')
 const [edited,mark]=useState(false)
 const updateValue=x=>{mark(true);setValue(x)}
 const asText=x=>plain?x:plainContent(x)

 const [v,set]=useState(item.look||{}),[side,choose]=useState('All'),[lock,link]=useState(true)
 const change=(k,x)=>set({...v,[k]:x})
 const border=v[side]||v.All||{}
 const update=(k,x)=>{let next={...v};if(side==='All')for(let s of ['Top','Right','Bottom','Left'])delete next[s]
 next[side]={size:1,color:'#126e69',style:'solid',...border,[k]:x};set(next)}
 const dim=(k,x)=>{let other=k==='Width'?'Height':'Width';set({...v,[k]:x,...(lock?{[other]:Math.max(1,Math.round(x*item.look[other]/item.look[k]))}:{})})}
 function apply(val){
  close();if(image)return saveImage(image,val)
  if(create)create.set(label.trim())
  if(layout)applyWidth(layout,width,config.previous)
  if(edited&&target){
   if(value===undefined)delete target[key]
   else {target[key]=value;if(fill||create)config.write(value)}
  }
  item.look=val;config.commit?.()
  if(create)return create.commit()
  save();render()
 }
 return <Dialog open onClose={close} fullWidth maxWidth="xs" aria-labelledby="edit-title">
 <DialogTitle id="edit-title">{name}</DialogTitle>
 <DialogContent dividers><Stack gap={2.3} pt={.5}>
 {image?<><Box sx={{background:'#f2f5f7',textAlign:'center',p:1}}><img src={image.src} style={{maxHeight:150,objectFit:'contain',aspectRatio:v.Width+'/'+v.Height,width:Math.min(v.Width,300),...lookCSS(v)}}/></Box>
 <Stack direction="row" gap={1}>{['Width','Height'].map(k=><TextField key={k} size="small" type="number" label={k+' (px)'} value={v[k]} onChange={e=>dim(k,e.target.value)}/>)}</Stack>
 <FormControlLabel label="Lock aspect ratio" control={<Switch checked={lock} onChange={e=>link(e.target.checked)}/>}/></>:<>
  {create?.ask&&<TextField autoFocus size="small" label={create.ask} value={label} onChange={e=>setLabel(e.target.value)}/>}
 {target&&<Stack gap={.6}>
 <TextField multiline={!plain} maxRows={4} size="small" label={config.caption||'Default value'} placeholder="Starting content for saved templates" value={asText(value??'')} onChange={e=>updateValue(plain?e.target.value:esc(e.target.value).replaceAll('\n','<br>'))}/>
 <Stack direction="row" flexWrap="wrap">{!create&&<Button size="small" onClick={()=>updateValue(current)}>Use current value</Button>}<Button size="small" onClick={()=>updateValue(undefined)}>Remove default</Button></Stack>
 {!create&&<FormControlLabel control={<Switch size="small" checked={fill} onChange={e=>setFill(e.target.checked)}/>} label={<Typography variant="caption">Also apply a changed default to this draft</Typography>}/>}
 </Stack>}
 {layout&&<Pick label="Grid width" options={widthsFor(config.previous)} value={width} change={setWidth}/>}
 {width==='Pair with previous'&&<Typography variant="caption">The previous element and this one will share a new row equally.</Typography>}
 <Typography variant="body2" color="text.secondary">Preview only · {config.axis?'Cell settings take priority over rows, then columns, then the table.':item.blocks?'Text settings affect the section title.':'Only this element will change.'}</Typography>
 <Stack direction="row" flexWrap="wrap"><Color label="Text" value={v.color} change={x=>change('color',x)}/><Color label="Background" value={v.backgroundColor} change={x=>change('backgroundColor',x)}/></Stack>
 <Stack direction="row" gap={1}><Pick label="Font" options={['',...fonts]} value={v.fontFamily} change={x=>change('fontFamily',x)}/><TextField fullWidth label="Size (px)" size="small" type="number" value={v.fontSize||''} onChange={e=>change('fontSize',e.target.value)}/></Stack>
 <Stack direction="row" gap={1}><Pick label="Alignment" options={['','left','center','right','justify']} value={v.textAlign} change={x=>change('textAlign',x)}/><Pick label="Weight" options={['','normal','bold']} value={v.fontWeight} change={x=>change('fontWeight',x)}/></Stack>
 </>}
 <Typography variant="subtitle2">Border</Typography>
 <ToggleButtonGroup size="small" fullWidth exclusive color="primary" value={side} onChange={(_,x)=>x&&choose(x)}>{['All','Top','Right','Bottom','Left'].map(x=><ToggleButton key={x} value={x}>{x}</ToggleButton>)}</ToggleButtonGroup>
 <Stack direction="row" gap={1}><Pick label="Style" options={['','none','solid','dashed','dotted','double','groove','ridge']} value={border.style} change={x=>update('style',x)}/><TextField fullWidth size="small" label="Width (px)" type="number" value={border.size??''} onChange={e=>update('size',e.target.value)}/></Stack>
 <Color label="Border color" value={border.color} change={x=>update('color',x||'#126e69')}/>
 {!image&&<Box sx={{p:2,bgcolor:'#f4f7fa'}}><div style={{padding:10,...lookCSS(v)}}>Sample text</div></Box>}
 </Stack></DialogContent>
 <DialogActions><Button color="error" onClick={()=>image?apply(null):set({})}>{image?'Remove':'Reset style'}</Button><Box flex={1}/><Button onClick={close}>Cancel</Button><Button variant="contained" disabled={!!create?.ask&&!label.trim()} onClick={()=>apply(v)}>{create?"Add":"Apply"}</Button></DialogActions>
 </Dialog>
}
window.showEditor=(item,name,image,config)=>panel.render(<ThemeProvider theme={theme}><Editor key={Date.now()} {...{item,name,image,config}}/></ThemeProvider>)
