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
    if(!document.getElementById('mp-vk-book-prototype-entry')){
      var bookButton=document.createElement('button');
      bookButton.id='mp-vk-book-prototype-entry';
      bookButton.type='button';
      bookButton.textContent='Тест публикации семейной книги';
      bookButton.setAttribute('aria-label','Открыть изолированный тест публикации семейной книги');
      bookButton.style.cssText='position:fixed;z-index:99999;left:10px;bottom:calc(64px + env(safe-area-inset-bottom,0px));max-width:calc(100vw - 20px);padding:10px 14px;border:1px solid #c5d3e2;border-radius:12px;background:#dce7f3;color:#13233b;font:700 13px/1.2 system-ui,sans-serif;box-shadow:0 3px 14px #0008;';
      bookButton.addEventListener('click',function(){
        bookButton.disabled=true;
        bookButton.textContent='Открываем тест…';
        var bookTarget=new URL('vk-public-book-prototype-test.html',window.location.href);
        bookTarget.search=window.location.search;
        window.location.assign(bookTarget.href);
      });
      document.body.appendChild(bookButton);
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',addEntry,{once:true});
  else addEntry();
  window.addEventListener('mp:vk-bridge-ready',addEntry);
})();