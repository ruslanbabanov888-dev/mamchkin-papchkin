/* MP_VK_MONETIZATION_PAUSED_V1
   Temporary moderation build: VK purchases are disabled.
   Add-on decks are available without payment during the moderation review.
   The original purchase implementation remains in Git history for a later,
   separately approved reactivation. No payment request is sent from this file.
*/
(function(){
 'use strict';
 const copy=(en,ru)=>window.MPI18n?.getLanguage?.()==='en'?en:ru;
 async function refresh(){return {active:false,configured:false,entitlements:[],purchasesDisabled:true};}
 async function status(){return refresh();}
 async function requireAccess(){return true;}
 function cardLabel(){return '';}
 function settingsHtml(){return '';}
 async function purchase(){
  if(typeof window.toast==='function')window.toast(copy('Purchases are temporarily unavailable.','Покупки временно отключены.'));
  return false;
 }
 window.MPPremiumAccount={settingsHtml,refresh,status,requireAccess,purchase,cardLabel,products:{},purchasesDisabled:true};
})();