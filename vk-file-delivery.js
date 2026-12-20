/* VK family-book handoff: only the finished standalone HTML copy is uploaded. */
(function(){
 'use strict';
 const API="https://hfjfjmkvqdqmdkcdeoxj.supabase.co/functions/v1/vk-book-transfer";
 function isVk(){
  try{
   const p=new URLSearchParams(location.search||'');
   return Boolean(
    (window.vkBridge&&typeof window.vkBridge.send==='function')||
    document.documentElement.classList.contains('vk-mini-app')||
    p.has('vk_app_id')||p.has('vk_platform')||p.has('vk_user_id')
   );
  }catch(_){return Boolean(window.vkBridge)}
 }
 async function sendBookToBrowser(blob,name){
  if(!isVk())throw new Error('Экспорт доступен только внутри приложения ВКонтакте.');
  const launchParams=String(location.search||'').replace(/^\?/,'');
  if(!launchParams)throw new Error('Не найдены параметры запуска VK. Закройте игру и откройте её заново из ВКонтакте.');
  const file=blob instanceof Blob?blob:new Blob([blob],{type:'text/html;charset=utf-8'});
  const response=await fetch(API,{
   method:'POST',
   headers:{
    'content-type':file.type||'text/html;charset=utf-8',
    'x-vk-launch-params':launchParams,
    'x-file-name':encodeURIComponent(name||'Семейная-книга.html')
   },
   body:file,
   cache:'no-store',
   credentials:'omit'
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok||!data.downloadUrl){
   if(response.status===401)throw new Error('ВКонтакте не подтвердил запуск приложения. Закройте игру и откройте её снова.');
   if(response.status===413)throw new Error('Размер книги превышает 50 МБ. Уменьшите размер видео в семейном архиве и повторите экспорт.');
   if(data.error==='temporary_upload_failed')throw new Error('Не удалось временно передать книгу на сервер. Проверьте интернет и повторите попытку.');
   throw new Error('Не удалось подготовить защищённую ссылку для скачивания.');
  }
  let opened=false,openError='';
  try{
   if(!window.vkBridge?.send)throw new Error('VK Bridge недоступен');
   await window.vkBridge.send('VKWebAppOpenLink',{link:data.downloadUrl});
   opened=true;
  }catch(error){openError=String(error?.message||error||'VKWebAppOpenLink unavailable').slice(0,160)}
  return {
   method:'vk-browser-link',
   downloadUrl:data.downloadUrl,
   expiresAt:data.expiresAt,
   opened,
   openError
  };
 }
 window.MPVkFileDelivery={isVk,sendBookToBrowser};
})();
