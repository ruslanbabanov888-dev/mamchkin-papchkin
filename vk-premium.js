/* VK edition: Premium billing is intentionally not connected until the VK payment provider is configured. */
(function(){
 'use strict';
 const message='Премиум-дополнения появятся в VK-версии после подключения оплаты ВКонтакте. Основная игра доступна бесплатно.';
 window.MPPremiumAccount={
  settingsHtml:()=>'<section class="p"><b>Premium</b><p>'+message+'</p></section>',
  refresh:()=>{},
  status:async()=>({active:false,provider:'vk',configured:false}),
  requireAccess:async()=>{if(typeof window.alert==='function')window.alert(message);return false;}
 };
})();