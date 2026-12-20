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
 async function shareInVk(blob,name,type){
  const file=blob instanceof File?blob:new File([blob],String(name||'family-book.html'),{type:type||blob?.type||'application/octet-stream'});
  if(!navigator.share||(typeof navigator.canShare==='function'&&!navigator.canShare({files:[file]}))){
   log('vk-share-unavailable','Web Share API does not support files');
   throw new Error('ВКонтакте не поддерживает прямое скачивание этого файла. Откройте игру во внешнем браузере и повторите попытку.');
  }
  try{
   await navigator.share({files:[file],title:String(name||'Мамчкин и Папчкин')});
   log('vk-share-handed-off',name);
   return {saved:false,shared:true,handedOff:true,method:'web-share'};
  }catch(error){
   if(error?.name==='AbortError'){log('vk-share-cancelled');return {cancelled:true,method:'web-share'};}
   log('vk-share-failed',error?.message||error);
   throw new Error('Не удалось передать книгу в системное меню Android: '+(error?.message||'неизвестная ошибка'));
  }
 }
 function download(blob,name,type){
  const file=blob instanceof Blob?blob:new Blob([blob],{type:type||'application/octet-stream'});
  const url=URL.createObjectURL(file),a=document.createElement('a');
  a.href=url;a.download=String(name||'download');a.rel='noopener';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  log('download-requested',name);
  return {saved:false,handedOff:true,method:'browser-download'};
 }
 async function shareBlob(blob,name,type){
  const file=blob instanceof File?blob:new File([blob],name||'share',{type:type||blob?.type||'application/octet-stream'});
  if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
   try{await navigator.share({files:[file],title:name||'Мамчкин и Папчкин'});log('share','native');return {shared:true,method:'web-share'};}
   catch(e){if(e?.name==='AbortError')return {cancelled:true};log('share-fallback',e?.message||e);}
  }
  return download(file,name,type);
 }
 window.MPPrinter={
  saveBlob:async(blob,name,type)=>{if(isVkMiniApp()){log('vk-download-path','native browser download');return download(blob,name,type)}return download(blob,name,type)},
  saveHtml:async(html,name)=>{const blob=new Blob([html],{type:'text/html;charset=utf-8'});if(isVkMiniApp()){log('vk-download-path','native browser download');return download(blob,name,'text/html')}return download(blob,name,'text/html')},
  shareBlob,
  printHtml:async(html,title)=>{const w=window.open('','_blank');if(!w)throw new Error('Браузер заблокировал окно печати');w.document.open();w.document.write(String(html));w.document.close();w.document.title=title||'Мамчкин и Папчкин';w.focus();setTimeout(()=>w.print(),350);log('print',title);return {printed:true};},
  getDiagnosticsText:()=>diagnostics.join('\\n')
 };
})();