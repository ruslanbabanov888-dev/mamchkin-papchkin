/* VK/Web browser file actions — privacy-preserving export, no cloud upload. */
(function(){
 'use strict';
 const diagnostics=[];
 const log=(step,detail)=>{diagnostics.push(step+(detail?': '+detail:''));if(diagnostics.length>40)diagnostics.shift()};
 function isVkMiniApp(){
  try{
   const params=new URLSearchParams(location.search||'');
   return Boolean(window.vkBridge||document.documentElement.classList.contains('vk-mini-app')||params.has('vk_app_id')||params.has('vk_platform'));
  }catch(_){return Boolean(window.vkBridge)}
 }
 function openBlobInCurrentWindow(blob,name,type){
  const file=blob instanceof Blob?blob:new Blob([blob],{type:type||'application/octet-stream'});
  const url=URL.createObjectURL(file);
  log('vk-open-current-window',name||'family-book.html');
  // Keep the Blob URL alive: the current document is about to be replaced.
  location.assign(url);
  return {opened:true,method:'vk-current-window'};
 }
 async function shareBlob(blob,name,type){
  const file=blob instanceof File?blob:new File([blob],name||'share',{type:type||blob?.type||'application/octet-stream'});
  if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
   try{await navigator.share({files:[file],title:name||'Мамчкин и Папчкин'});log('share','native');return {shared:true,method:'web-share'};}
   catch(e){if(e?.name==='AbortError')return {cancelled:true};log('share-fallback',e?.message||e);}
  }
  const url=URL.createObjectURL(file),a=document.createElement('a');
  a.href=url;a.download=String(name||'download');a.rel='noopener';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  log('download-requested',name);
  return {saved:false,handedOff:true,method:'browser-download'};
 }
 window.MPPrinter={
  saveBlob:async(blob,name,type)=>{if(isVkMiniApp())return openBlobInCurrentWindow(blob,name,type);return shareBlob(blob,name,type)},
  saveHtml:async(html,name)=>{const blob=new Blob([html],{type:'text/html;charset=utf-8'});if(isVkMiniApp())return openBlobInCurrentWindow(blob,name,'text/html');return shareBlob(blob,name,'text/html')},
  shareBlob,
  printHtml:async(html,title)=>{const w=window.open('','_blank');if(!w)throw new Error('Браузер заблокировал окно печати');w.document.open();w.document.write(String(html));w.document.close();w.document.title=title||'Мамчкин и Папчкин';w.focus();setTimeout(()=>w.print(),350);log('print',title);return {printed:true};},
  getDiagnosticsText:()=>diagnostics.join('\\n')
 };
})();