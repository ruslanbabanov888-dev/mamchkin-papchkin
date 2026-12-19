/* Winter music for Mamchkin & Papchkin.
   A lightweight Web Audio arrangement of the public-domain Jingle Bells melody.
   Audio starts only after an explicit user tap; no external audio file or service. */
(()=> {
 'use strict';
 if(window.MPWinterMusic) return;
 const KEY='mp_winter_music_enabled_v1';
 const melody=[
  ['E5',.28],['E5',.28],['E5',.56],['E5',.28],['E5',.28],['E5',.56],
  ['E5',.28],['G5',.28],['C5',.38],['D5',.18],['E5',.85],
  ['F5',.28],['F5',.28],['F5',.38],['F5',.22],['F5',.28],['E5',.28],['E5',.28],['E5',.18],['E5',.18],
  ['D5',.28],['D5',.28],['E5',.28],['D5',.56],['G5',.65]
 ];
 const hz={C5:523.25,D5:587.33,E5:659.25,F5:698.46,G5:783.99};
 let ctx=null,timer=null,playing=false,step=0,button=null;
 const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 function paint(){if(!button)return;button.textContent=playing?'🔔 Музыка: вкл.':'🔕 Музыка: выкл.';button.setAttribute('aria-pressed',String(playing));}
 function tone(freq,duration,when,volume=.045){
  if(!ctx)return;
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(freq,when);
  gain.gain.setValueAtTime(.0001,when);
  gain.gain.exponentialRampToValueAtTime(volume,when+.025);
  gain.gain.exponentialRampToValueAtTime(.0001,when+duration);
  osc.connect(gain);gain.connect(ctx.destination);
  osc.start(when);osc.stop(when+duration+.03);
 }
 function tick(){
  if(!playing||!ctx)return;
  const [note,duration]=melody[step];
  const now=ctx.currentTime;
  tone(hz[note],Math.min(duration*.9,.72),now,.038);
  if(step%3===0)tone(hz[note]/2,Math.min(duration*.72,.45),now,.012);
  step=(step+1)%melody.length;
  timer=setTimeout(tick,Math.round(duration*1000));
 }
 async function start(){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC){if(button)button.title='В этом браузере нет поддержки Web Audio';return false;}
  try{
   ctx=ctx||new AC();
   if(ctx.state==='suspended')await ctx.resume();
   playing=true;step=0;localStorage.setItem(KEY,'1');paint();tick();return true;
  }catch(e){console.warn('Winter music could not start',e);playing=false;paint();return false;}
 }
 function stop(){
  playing=false;if(timer)clearTimeout(timer);timer=null;
  if(ctx&&ctx.state!=='closed')ctx.suspend().catch(()=>{});
  localStorage.setItem(KEY,'0');paint();
 }
 function toggle(){if(playing)stop();else start();}
 function mount(){
  if(button||!document.body)return;
  const style=document.createElement('style');
  style.textContent='.mp-winter-music{position:fixed;z-index:12000;top:calc(env(safe-area-inset-top,0px) + 10px);right:12px;border:1px solid rgba(202,215,232,.62);border-radius:24px;padding:9px 13px;background:rgba(8,22,44,.88);color:#e5edf7;font:600 12px/1.2 system-ui,sans-serif;letter-spacing:.1px;box-shadow:0 3px 16px rgba(0,0,0,.2);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);cursor:pointer}.mp-winter-music:focus-visible{outline:2px solid #fff;outline-offset:3px}@media(max-width:420px){.mp-winter-music{top:calc(env(safe-area-inset-top,0px) + 7px);right:8px;padding:8px 10px;font-size:11px}}@media(prefers-reduced-motion:reduce){.mp-winter-music{transition:none}}';
  document.head.appendChild(style);
  button=document.createElement('button');button.type='button';button.className='mp-winter-music';button.setAttribute('aria-label','Включить или выключить новогоднюю музыку');button.addEventListener('click',toggle);document.body.appendChild(button);paint();
 }
 window.MPWinterMusic={start,stop,toggle,isPlaying:()=>playing};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop();});
})();