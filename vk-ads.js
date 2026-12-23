/* MP_VK_ADS_V1 — conservative VK Mini Apps advertising integration.
   Ads are requested only through VK Bridge. No third-party ad SDKs or tracking. */
(function(){
 'use strict';
 const KEY='mp_vk_ads_v1',COOLDOWN=10*60*1000,EVERY=3;
 const state={ready:false,bannerAvailable:false,nativeAvailable:false,lastBannerTab:'',busy:false};let sessionInterstitials=0;
 const read=()=>{try{return Object.assign({rounds:0,lastInterstitial:0,sessionShown:0},JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){return {rounds:0,lastInterstitial:0,sessionShown:0}}};
 const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}};
 const bridge=()=>window.vkBridge&&typeof window.vkBridge.send==='function';
 const send=(method,params)=>{if(!bridge())return Promise.reject(new Error('VK Bridge is not ready'));return window.vkBridge.send(method,params)};
 async function check(){
  if(!bridge())return {bridge:false,banner:false,interstitial:false,reward:false};
  const out={bridge:true,banner:false,interstitial:false,reward:false};
  try{const r=await send('VKWebAppCheckBannerAd');out.banner=!!r?.result}catch(e){console.info('[MP VK Ads] banner check:',e?.message||e)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'interstitial',use_waterfall:true});out.interstitial=!!r?.result}catch(e){console.info('[MP VK Ads] interstitial check:',e?.message||e)}
  try{const r=await send('VKWebAppCheckNativeAds',{ad_format:'reward',use_waterfall:true});out.reward=!!r?.result}catch(e){console.info('[MP VK Ads] rewarded check:',e?.message||e)}
  state.ready=true;state.bannerAvailable=out.banner;state.nativeAvailable=out.interstitial;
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
 window.MPVKAds={check,hideBanner,onRoundComplete,status:()=>({bridge:bridge(),...state,settings:read()})};
 window.addEventListener('mp:screen-change',onScreen);
 window.addEventListener('mp:vk-bridge-ready',async()=>{await check();const t=document.querySelector('#nav button.on');const tab=t?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';syncBanner(tab,false)});
 async function startup(){await check();const active=document.querySelector('#nav button.on');const current=active?.getAttribute('onclick')?.match(/tab='([^']+)'/)?.[1]||'home';await syncBanner(current,false)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startup,{once:true});else startup();
})();