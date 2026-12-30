const {contextBridge,ipcRenderer}=require('electron')
if(location.protocol==='file:'){
 contextBridge.exposeInMainWorld('desktop',{run:(cmd,v)=>ipcRenderer.invoke('desktop',cmd,v),listen:f=>ipcRenderer.on('refresh',()=>f())})
}else{
 contextBridge.exposeInMainWorld('souqary',{options:()=>ipcRenderer.send('options')})
 window.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.key===','){e.preventDefault();ipcRenderer.send('options')}
 })
}
