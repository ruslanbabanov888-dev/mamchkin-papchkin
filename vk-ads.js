/* MP_VK_ADS_V1 — conservative VK Mini Apps advertising integration.
   Ads are requested only through VK Bridge. No third-party ad SDKs or tracking. */
(function(){
 'use strict';
 const KEY='mp_vk_ads_v1',COOLDOWN=10*60*1000,EVERY=3;
 const state={ready:false,bannerAvailable:false,nativeAvailable:false,lastBannerTab:'',busy:false,errors:{},rewardAvailable:false};let sessionInterstitials=0;
 const read=()=>{try{return Object.assign({rounds:0,lastInterstitial:0,sessionShown:0},JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){return {rounds:0,lastInterstitial:0,sessionShown:0}}};
 const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}};
 const bridge=()=>window.vkBridge&&typeof window.vkBridge.send==='function';
 const send=(method,params)=>{if(!bridge())return Promise.reject(new Error('VK Bridge is not ready'));return window.vkBridge.send(method,params)};
 async function check(){
  if(!bridge())return {bridge:false,banner:false,interstitial:false,reward:false};
  const out={bridge:true,banner:false,interstitial:false,reward:false},errors={};
  try{const r=await send('VKWebAppCheckBannerAd');out.banner=!!r?.result;if(!r?.result)errors.banner='VK не сообщил о доступном баннере'}catch(e){errors.banner=e?.message||String(e);console.info('[MP VK Ads] banner check:',errors.banner)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'interstitial',use_waterfall:true});out.interstitial=!!r?.result;if(!r?.result)errors.interstitial='VK не сообщил о доступной полноэкранной рекламе'}catch(e){errors.interstitial=e?.message||String(e);console.info('[MP VK Ads] interstitial check:',errors.interstitial)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'reward',use_waterfall:true});out.reward=!!r?.result;if(!r?.result)errors.reward='VK не сообщил о доступном rewarded-формате'}catch(e){errors.reward=e?.message||String(e);console.info('[MP VK Ads] rewarded check:',errors.reward)}
  state.ready=true;state.errors=errors;state.rewardAvailable=out.reward;state.bannerAvailable=out.banner;state.nativeAvailable=out.interstitial;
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
  if(!bridge()||state.busy)return;
  const v=read();v.rounds=(v.rounds||0)+1;write(v);
  if(v.rounds%EVERY!==0)return;
  if(Date.now()-(v.lastInterstitial||0)<COOLDOWN)return;
  if(sessionInterstitials>=2)return;
  state.busy=true;
  try{
   const available=await send('VKWebAppCheckNativeAds',{ad_format:'interstitial',use_waterfall:true});
   if(!available?.result)return;
   await new Promise(resolve=>setTimeout(resolve,900));
   const shown=await send('VKWebAppShowNativeAds',{ad_format:'interstitial',use_waterfall:true});
   if(shown?.result){v.lastInterstitial=Date.now();sessionInterstitials++;write(v);console.info('[MP VK Ads] interstitial shown after completed rounds:',mode)}
  }catch(e){console.info('[MP VK Ads] interstitial not shown:',e?.message||e)}
  finally{state.busy=false}
 }
 function onScreen(e){const d=e?.detail||{};syncBanner(d.tab,!!d.bookOpen)}
 const statusText=()=>{const s={bridge:bridge(),...state};const esc=v=>String(v||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));const line=(name,ok,detail)=>'<p class="mu">'+name+': <b>'+(ok?'доступно':'недоступно')+'</b>'+(detail?' — '+esc(detail):'')+'</p>';return line('VK Bridge',s.bridge,s.bridge?'подключён':'не подключён')+line('Баннер',s.bannerAvailable,s.errors.banner)+line('Полноэкранная реклама',s.nativeAvailable,s.errors.interstitial)+line('Rewarded-реклама',s.rewardAvailable,s.errors.reward)};
 function settingsHtml(){return '<section class="p"><h2>Диагностика рекламы VK</h2><div id="mp-vk-ad-diagnostics">'+statusText()+'</div><button class="b s" onclick="MPVKAds.refreshDiagnostics()">Проверить доступность рекламы</button><p class="mu">Наличие рекламы зависит от ответа рекламной системы VK. Приложение не может принудительно создать рекламный показ.</p></section>'}
 async function refreshDiagnostics(){const el=document.getElementById('mp-vk-ad-diagnostics');if(el)el.textContent='Проверяем…';await check();if(el)el.innerHTML=statusText();return status()}
 window.MPVKAds={check,hideBanner,onRoundComplete,status:()=>({bridge:bridge(),...state,settings:read()}),settingsHtml,refreshDiagnostics};
 window.addEventListener('mp:screen-change',onScreen);
 window.addEventListener('mp:vk-bridge-ready',async()=>{await check();const t=document.querySelector('#nav button.on');const tab=t?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';syncBanner(tab,false)});
 async function startup(){await check();const active=document.querySelector('#nav button.on');const current=active?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';await syncBanner(current,false)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startup,{once:true});else startup();
})();