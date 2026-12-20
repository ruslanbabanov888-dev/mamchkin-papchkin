(function(){
  'use strict';
  function addEntry(){
    if(!document.documentElement.classList.contains('vk-mini-app')) return;
    if(document.getElementById('mp-vk-photo-test-entry')) return;
    var button=document.createElement('button');
    button.id='mp-vk-photo-test-entry';
    button.type='button';
    button.textContent='Технический тест VK Photos';
    button.setAttribute('aria-label','Открыть временную проверку загрузки фотографий VK');
    button.style.cssText='position:fixed;z-index:99999;left:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));max-width:calc(100vw - 20px);padding:10px 14px;border:1px solid #9aa9bd;border-radius:12px;background:#172440;color:#eef3fa;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 3px 14px #0008;';
    button.addEventListener('click',function(){
      button.disabled=true;
      button.textContent='Открываем тест…';
      var target=new URL('vk-media-storage-test.html',window.location.href);
      target.search=window.location.search;
      window.location.assign(target.href);
    });
    document.body.appendChild(button);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',addEntry,{once:true});
  else addEntry();
  window.addEventListener('mp:vk-bridge-ready',addEntry);
})();