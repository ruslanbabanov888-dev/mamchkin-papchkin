/* MP_VK_ADS_V1 — conservative VK Mini Apps advertising integration.
   Ads are requested only through VK Bridge. No third-party ad SDKs or tracking. */
(function(){
 'use strict';
 const KEY='mp_vk_ads_v1',HISTORY_KEY='mp_vk_ads_history_v1',COOLDOWN=10*60*1000,EVERY=3,HISTORY_LIMIT=80;
 const state={ready:false,bannerAvailable:false,nativeAvailable:false,lastBannerTab:'',busy:false,errors:{},rewardAvailable:false};
 let sessionInterstitials=0;
 const read=()=>{try{return Object.assign({rounds:0,lastInterstitial:0,sessionShown:0,totalShown:0},JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){return {rounds:0,lastInterstitial:0,sessionShown:0,totalShown:0}}};
 const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}};
 const readHistory=()=>{try{const v=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(v)?v.slice(0,HISTORY_LIMIT):[]}catch(e){return []}};
 const writeHistory=v=>{try{localStorage.setItem(HISTORY_KEY,JSON.stringify(v.slice(0,HISTORY_LIMIT)))}catch(e){}};
 const esc=v=>String(v==null?'':v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const stamp=()=>new Date().toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 function record(type,detail){
  const items=readHistory();
  items.unshift({at:Date.now(),type,detail:detail||{}});
  writeHistory(items);
  renderHistory();
 }
 const bridge=()=>window.vkBridge&&typeof window.vkBridge.send==='function';
 const send=(method,params)=>{if(!bridge())return Promise.reject(new Error('VK Bridge is not ready'));return window.vkBridge.send(method,params)};
 async function check(){
  if(!bridge()){
   state.ready=false;state.errors={bridge:'VK Bridge не подключён'};
   record('availability',{source:'Диагностика',bridge:false});
   return {bridge:false,banner:false,interstitial:false,reward:false};
  }
  const out={bridge:true,banner:false,interstitial:false,reward:false},errors={};
  try{const r=await send('VKWebAppCheckBannerAd');out.banner=!!r?.result;if(!r?.result)errors.banner='VK не сообщил о доступном баннере'}catch(e){errors.banner=e?.message||String(e);console.info('[MP VK Ads] banner check:',errors.banner)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'interstitial',use_waterfall:true});out.interstitial=!!r?.result;if(!r?.result)errors.interstitial='VK не сообщил о доступной полноэкранной рекламе'}catch(e){errors.interstitial=e?.message||String(e);console.info('[MP VK Ads] interstitial check:',errors.interstitial)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'reward',use_waterfall:true});out.reward=!!r?.result;if(!r?.result)errors.reward='VK не сообщил о доступном rewarded-формате'}catch(e){errors.reward=e?.message||String(e)}
  state.ready=true;state.errors=errors;state.rewardAvailable=out.reward;state.bannerAvailable=out.banner;state.nativeAvailable=out.interstitial;
  record('availability',{source:'Диагностика',bridge:true,banner:out.banner,interstitial:out.interstitial,reward:out.reward,errors});
  console.info('[MP VK Ads] availability',out);return out;
 }
 async function hideBanner(){if(!bridge())return;try{await send('VKWebAppHideBannerAd')}catch(e){}state.lastBannerTab=''}
 async function syncBanner(tab,bookOpen){
  const allowed=['home','decks','tickets'].includes(tab)&&!bookOpen;
  if(!allowed||!bridge()){if(state.lastBannerTab)await hideBanner();return}
  if(state.lastBannerTab===tab)return;
  try{
   const available=await send('VKWebAppCheckBannerAd');
   if(!available?.result){if(state.lastBannerTab)await hideBanner();return}
   const shown=await send('VKWebAppShowBannerAd',{banner_location:'top',layout_type:'resize',can_close:true});
   if(shown?.result){state.lastBannerTab=tab;console.info('[MP VK Ads] top banner shown on',tab)}
  }catch(e){console.info('[MP VK Ads] banner not shown:',e?.message||e)}
 }
 async function onRoundComplete(mode){
  const v=read();
  if(!bridge()){record('skipped',{mode,reason:'VK Bridge не подключён; раунд не учтён'});return}
  if(state.busy){record('skipped',{mode,reason:'Предыдущая рекламная операция ещё выполняется'});return}
  v.rounds=(v.rounds||0)+1;write(v);
  record('round_complete',{mode,round:v.rounds});
  if(v.rounds%EVERY!==0){record('skipped',{mode,round:v.rounds,reason:'Порог ещё не достигнут: проверка выполняется на каждом третьем накопленном раунде'});return}
  const remaining=COOLDOWN-(Date.now()-(v.lastInterstitial||0));
  if(remaining>0){record('skipped',{mode,round:v.rounds,reason:'Действует пауза 10 минут после предыдущего показа'});return}
  if(sessionInterstitials>=2){record('skipped',{mode,round:v.rounds,reason:'Достигнут лимит — 2 полноэкранных показа за текущую сессию'});return}
  state.busy=true;
  let stage='проверка доступности';
  try{
   const available=await send('VKWebAppCheckNativeAds',{ad_format:'interstitial',use_waterfall:true});
   record('interstitial_check',{mode,round:v.rounds,available:!!available?.result});
   if(!available?.result){record('not_shown',{mode,round:v.rounds,reason:'VK не предоставил доступную полноэкранную рекламу'});return}
   await new Promise(resolve=>setTimeout(resolve,900));
   stage='запрос показа';
   record('show_request',{mode,round:v.rounds});
   const shown=await send('VKWebAppShowNativeAds',{ad_format:'interstitial',use_waterfall:true});
   if(shown?.result){
    v.lastInterstitial=Date.now();v.totalShown=(v.totalShown||0)+1;sessionInterstitials++;write(v);
    record('shown',{mode,round:v.rounds,total:v.totalShown,session:sessionInterstitials});
    console.info('[MP VK Ads] interstitial shown after completed rounds:',mode);
   }else record('not_shown',{mode,round:v.rounds,reason:'VK принял запрос, но не подтвердил показ'});
  }catch(e){
   const message=e?.message||String(e);
   record('error',{mode,round:v.rounds,stage,reason:message});
   console.info('[MP VK Ads] interstitial not shown:',message);
  }finally{state.busy=false}
 }
 function onScreen(e){const d=e?.detail||{};syncBanner(d.tab,!!d.bookOpen)}
 const statusText=()=>{
  const s={bridge:bridge(),...state};
  const line=(name,ok,detail)=>'<p class="mu">'+name+': <b>'+(ok?'доступно':'недоступно')+'</b>'+(detail?' — '+esc(detail):'')+'</p>';
  return line('VK Bridge',s.bridge,s.bridge?'подключён':'не подключён')+line('Баннер',s.bannerAvailable,s.errors.banner)+line('Полноэкранная реклама',s.nativeAvailable,s.errors.interstitial)+line('Rewarded-реклама',s.rewardAvailable,s.errors.reward);
 };
 const eventLabel=e=>{
  const d=e.detail||{};
  switch(e.type){
   case 'round_complete':return 'Раунд №'+d.round+' завершён'+(d.mode?' · '+d.mode:'');
   case 'skipped':return 'Показ пропущен: '+(d.reason||'условие не выполнено');
   case 'interstitial_check':return 'Проверка полноэкранной рекламы: '+(d.available?'доступна':'недоступна');
   case 'show_request':return 'Отправлен запрос на показ';
   case 'shown':return 'VK подтвердил показ · всего: '+d.total+' · за сессию: '+d.session;
   case 'not_shown':return 'Реклама не показана: '+(d.reason||'нет подтверждения');
   case 'error':return 'Ошибка ('+(d.stage||'рекламная операция')+'): '+(d.reason||'неизвестно');
   case 'availability':return 'Диагностика: '+(d.bridge?'Bridge подключён':'Bridge не подключён')+(d.bridge?' · баннер '+(d.banner?'да':'нет')+' · interstitial '+(d.interstitial?'да':'нет')+' · rewarded '+(d.reward?'да':'нет'):'');
   default:return e.type;
  }
 };
 function renderHistory(){
  const el=document.getElementById('mp-vk-ad-history');if(!el)return;
  const items=readHistory(),v=read();
  const rows=items.slice(0,30).map(e=>'<div class="mu" style="padding:7px 0;border-bottom:1px solid var(--line,#ddd)"><b>'+esc(stampFor(e.at))+'</b> — '+esc(eventLabel(e))+'</div>').join('');
  el.innerHTML='<p class="mu">Раундов учтено: <b>'+esc(v.rounds||0)+'</b> · Показов за всё время: <b>'+esc(v.totalShown||0)+'</b> · За эту сессию: <b>'+esc(sessionInterstitials)+'</b></p>'+(rows||'<p class="mu">Событий пока нет. История начнёт заполняться после проверки рекламы или завершения раунда.</p>');
 }
 function stampFor(value){try{return new Date(value).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}catch(e){return ''}}
 function settingsHtml(){
  return '<section class="p"><h2>Диагностика рекламы VK</h2><div id="mp-vk-ad-diagnostics">'+statusText()+'</div><button class="b s" onclick="MPVKAds.refreshDiagnostics()">Проверить доступность рекламы</button><p class="mu">Наличие рекламы зависит от ответа рекламной системы VK. Приложение не может принудительно создать рекламный показ.</p><h3>История рекламных событий</h3><div id="mp-vk-ad-history"></div><button class="b s" onclick="MPVKAds.clearHistory()">Очистить историю</button><p class="mu">История хранится только в локальном хранилище этого устройства. Очистка истории не сбрасывает счётчик раундов, паузу или лимиты показов.</p></section>';
 }
 async function refreshDiagnostics(){
  const el=document.getElementById('mp-vk-ad-diagnostics');if(el)el.textContent='Проверяем…';
  await check();
  if(el)el.innerHTML=statusText();
  renderHistory();return status();
 }
 function clearHistory(){try{localStorage.removeItem(HISTORY_KEY)}catch(e){}renderHistory()}
 function status(){return {bridge:bridge(),...state,settings:read(),sessionInterstitials,history:readHistory()}}
 window.MPVKAds={check,hideBanner,onRoundComplete,status,settingsHtml,refreshDiagnostics,clearHistory};
 window.addEventListener('mp:screen-change',onScreen);
 window.addEventListener('mp:vk-bridge-ready',async()=>{await check();const t=document.querySelector('#nav button.on');const tab=t?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';syncBanner(tab,false)});
 async function startup(){await check();const active=document.querySelector('#nav button.on');const current=active?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';await syncBanner(current,false)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startup,{once:true});else startup();
})();