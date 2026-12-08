/* VK edition: one-time purchases via VK Votes. Access is confirmed only by the signed server callback. */
(function(){
 'use strict';
 const API='https://hfjfjmkvqdqmdkcdeoxj.supabase.co/functions/v1/vk-payments';
 const PRODUCTS={
  waiting_deck:{key:'waiting',title:'Уровень «Ожидание»',price:50},
  team_deck:{key:'team',title:'Командный режим',price:50},
  secret_deck:{key:'secret',title:'Секретный уровень',price:50},
  family_archive:{key:'mem',title:'Семейный архив',price:99}
 };
 let owned=new Set(),lastStatus=null,loading=false;
 const productForKey=key=>Object.keys(PRODUCTS).find(id=>PRODUCTS[id].key===key)||'';
 const launchParams=()=>String(window.location.search||'').replace(/^\?/,'');
 const inVk=()=>!!(window.vkBridge&&typeof window.vkBridge.send==='function');
 const isOwned=id=>owned.has(id);
 const copy=(en,ru)=>MPI18n?.getLanguage?.()==='en'?en:ru;
 async function status(){
  if(!inVk())return {active:false,configured:false,entitlements:[]};
  const launch=launchParams();
  if(!launch)return {active:false,configured:false,entitlements:[]};
  const response=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'status',launch_params:launch}),cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw new Error(data.error||'vk_entitlements_unavailable');
  owned=new Set(Array.isArray(data.entitlements)?data.entitlements:[]);
  lastStatus={active:true,configured:true,vk_user_id:data.vk_user_id,entitlements:Array.from(owned)};
  return lastStatus;
 }
 async function refresh(){
  if(loading)return lastStatus;
  loading=true;
  try{return await status()}catch(error){console.warn('VK purchase status unavailable',error);return lastStatus||{active:false,configured:false,entitlements:[]}}
  finally{loading=false}
 }
 function cardLabel(key){
  const id=productForKey(key);if(!id)return '';
  if(isOwned(id))return copy('Purchased','Куплено');
  return PRODUCTS[id].price+' '+copy('votes · unlock','голосов · открыть');
 }
 function purchaseInfo(id){
  const p=PRODUCTS[id];if(!p)return '';
  return '<p class="mu">'+(MPI18n?.getLanguage?.()==='en'?'One-time purchase. Access is linked to your VK account.':'Разовая покупка. Доступ привязывается к вашему VK ID.')+'</p><button class="b" onclick="window.MPPremiumAccount.purchase(\''+id+'\')">'+(MPI18n?.getLanguage?.()==='en'?'Buy for ':'Купить за ')+p.price+' '+(MPI18n?.getLanguage?.()==='en'?'votes':'голосов')+'</button>';
 }
 async function purchase(id){
  const p=PRODUCTS[id];if(!p)return false;
  if(!inVk()){window.alert(copy('Purchases are available only when the app is opened inside VK.','Покупки доступны только при запуске приложения внутри ВКонтакте.'));return false;}
  try{
   await refresh();
   if(isOwned(id)){window.alert(copy('This item is already purchased.','Это дополнение уже куплено.'));return true;}
   const result=await window.vkBridge.send('VKWebAppShowOrderBox',{type:'item',item:id});
   if(result?.status!=='success')return false;
   for(let i=0;i<12;i++){
    await new Promise(resolve=>setTimeout(resolve,1000));
    await refresh();
    if(isOwned(id)){
     if(typeof window.M==='function')window.M();
     if(window.A?.dm)await window.A.dm(p.key);
     return true;
    }
   }
   window.alert(copy('VK accepted the purchase window, but the server has not confirmed the order yet. Please wait a moment and reopen the deck.','Покупка ожидает подтверждения сервера. Подождите немного и снова откройте колоду.'));
   return false;
  }catch(error){
   console.error('VK purchase failed',error);
   window.alert(copy('Could not complete the purchase. Please try again inside VK.','Не удалось завершить покупку. Попробуйте ещё раз внутри ВКонтакте.'));
   return false;
  }
 }
 async function requireAccess(key){
  const id=productForKey(key);if(!id)return true;
  try{await refresh()}catch{}
  if(isOwned(id))return true;
  const p=PRODUCTS[id],en=MPI18n?.getLanguage?.()==='en';
  const title=en?({
   waiting_deck:'Waiting Level',team_deck:'Team Mode',secret_deck:'Secret Level',family_archive:'Family Archive'
  }[id]):p.title;
  const message=en?'This add-on is a one-time purchase for '+p.price+' VK votes. It will remain linked to your VK account.':'Это дополнение приобретается один раз за '+p.price+' голосов ВКонтакте. Покупка навсегда привязывается к вашему VK ID.';
  if(typeof window.M==='function')window.M('<h2>'+title+'</h2><p>'+message+'</p>'+purchaseInfo(id)+'<button class="b s" onclick="M()">'+(en?'Not now':'Позже')+'</button>');
  else window.alert(message);
  return false;
 }
 function settingsHtml(){
  const en=MPI18n?.getLanguage?.()==='en';
  return '<section class="p"><b>'+(en?'VK purchases':'Покупки ВКонтакте')+'</b><p class="mu">'+(en?'One-time purchases are linked to your VK account.':'Разовые покупки привязываются к вашему VK ID.')+'</p>'+
   Object.keys(PRODUCTS).map(id=>{const p=PRODUCTS[id],done=isOwned(id);return '<div class="r2"><span><b>'+p.title+'</b><br><small>'+(done?(en?'Purchased':'Куплено'):p.price+' '+(en?'votes':'голосов'))+'</small></span>'+(done?'<span>✓</span>':'<button class="b s sm" onclick="window.MPPremiumAccount.purchase(\''+id+'\')">'+(en?'Buy':'Купить')+'</button>')+'</div>'}).join('')+
   '<button class="b s" onclick="window.MPPremiumAccount.refresh().then(()=>{if(window.A?.set)window.A.set()})">'+(en?'Refresh purchases':'Обновить покупки')+'</button></section>';
 }
 window.MPPremiumAccount={settingsHtml,refresh,status,requireAccess,purchase,cardLabel,products:PRODUCTS};
})();
