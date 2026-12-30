// The code inside a player on somebody else's website (lib/embed-page.ts).
// Plain browser JavaScript kept as text, so nothing from the website's own
// bundle (sign-in, Google Tag Manager, error reports) comes along with it.
//
// It stores nothing: no cookies, no local storage. The audio isn't touched
// until someone presses play, so a page view never counts as a play.
//
// WordPress shows players from sites it doesn't know in a locked frame, where
// links are dead and only two messages get out ("height" and "link", with the
// secret it puts in the address). Both are sent below, so links work there too.
//
// Keep it free of backticks and dollar-brace: it sits in a template string.
export const EMBED_SCRIPT = `
(function(){
"use strict";
var D=JSON.parse(document.getElementById("data").textContent);
function el(id){return document.getElementById(id)}
var a=el("audio"),play=el("play"),seek=el("seek"),end=el("end"),said=el("said"),i=0,loaded=-1,wait=0,live=D.kind==="live",want=false;
var secret=(location.hash.match(/secret=([A-Za-z0-9]+)/)||[])[1];
var ICON={play:"M8 5v14l11-7z",pause:"M6 5h4v14H6zM14 5h4v14h-4z"};
function clock(s){s=Math.max(0,Math.floor(s||0));var h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=("0"+s%60).slice(-2);return h?h+":"+("0"+m).slice(-2)+":"+r:m+":"+r}
function up(m){if(parent!==window)try{parent.postMessage(m,"*")}catch(e){}}
function tell(t){said.textContent=t||"";said.hidden=!t}
function ep(){return D.list[i]}
function length(){return loaded===i&&isFinite(a.duration)&&a.duration?a.duration:(ep()&&ep().seconds)||0}
function at(){return loaded===i?a.currentTime:wait}
function draw(){
  var on=want&&!a.ended;
  play.querySelector("path").setAttribute("d",on?ICON.pause:ICON.play);
  play.setAttribute("aria-label",on?"Pause":"Play");
  play.classList.toggle("busy",want&&(a.readyState<3||a.seeking)&&!a.ended);
  if(live)return;
  var n=length(),t=at();
  seek.max=n||1;seek.value=Math.min(t,n||0);seek.disabled=!n;
  seek.style.setProperty("--p",(n?Math.min(100,t/n*100):0)+"%");
  seek.setAttribute("aria-valuetext",clock(t)+" of "+clock(n));
  el("now").textContent=clock(t);el("len").textContent=n?clock(n):"--:--";
}
function media(title,by,art){
  if("mediaSession" in navigator&&window.MediaMetadata)try{navigator.mediaSession.metadata=new MediaMetadata({title:title,artist:by,artwork:[{src:new URL(art,location.href).href}]})}catch(e){}
}
function show(n){
  i=n;var e=ep();
  if(!e)return;
  el("title").textContent=e.title;el("title").href=e.href;el("artlink").href=e.href;
  if(el("art").getAttribute("src")!==e.art)el("art").src=e.art;
  el("note").textContent=e.note;el("note").hidden=!e.note;
  document.querySelectorAll("#list button").forEach(function(b,k){b.setAttribute("aria-current",k===n?"true":"false")});
}
function fail(){
  want=false;draw();
  // Was it taken down, or did embedding get turned off? The page says which.
  fetch(D.self,{credentials:"omit",cache:"no-store"}).then(function(r){return r.ok?r.text():""}).then(function(t){
    if(!t||(!live&&t.indexOf(ep().id)<0))location.reload();
    else tell("The audio didn't load. Press play to try again.");
  }).catch(function(){tell("The audio didn't load. Check your connection and press play again.")});
}
function go(){
  want=true;tell("");end.hidden=true;
  if(live)return tune();
  if(loaded!==i||a.error){
    var from=a.error?at():wait;
    loaded=i;a.src=ep().src;
    if(from>0){a.currentTime=from;a.addEventListener("loadedmetadata",function(){if(a.currentTime<from-1)a.currentTime=from},{once:true})}
    media(ep().title,D.show,ep().art);
  }
  if(a.ended)a.currentTime=0;
  start();
}
function start(){
  if(room)room.postMessage(me);
  draw();
  var p=a.play();
  if(p)p.catch(function(e){if(e.name==="AbortError")return;if(e.name==="NotAllowedError"){want=false;draw();return}fail()});
}
// The station: ask what's on this second, join it there, ask again at its end.
function tune(){
  draw();
  fetch("/embed/live/now",{credentials:"omit",cache:"no-store"}).then(function(r){return r.json()}).then(function(s){
    onAir(s);
    if(!want||!s.on)return;
    a.src=s.now.src;
    var asked=Date.now(),gone=(Date.parse(s.at)-Date.parse(s.now.started_at))/1000;
    a.addEventListener("loadedmetadata",function(){var t=gone+(Date.now()-asked)/1000;if(t>1&&t<a.duration)a.currentTime=t},{once:true});
    start();
  }).catch(fail);
}
function onAir(s){
  play.disabled=!s.on;if(!s.on)want=false;
  el("title").textContent=s.on?s.now.title:"Off the air right now";
  el("note").textContent=s.on?(s.now.by?s.now.by+" · ":"")+"AI-made music":"The station plays here as soon as it's back.";
  if(s.on)media(s.now.title,s.now.by||"NEON Live","/embed-files/live.jpg");
  draw();
}
function pick(n,from){a.pause();show(n);wait=from||0;if(loaded===n){loaded=-1}go()}
function jump(t){
  t=Math.max(0,Math.min(t,length()));
  if(loaded===i)a.currentTime=t;else wait=t;
  draw();
}
var me=Math.random(),room=null;
// Two players on one page: starting one pauses the other.
try{room=new BroadcastChannel("neon-embed");room.onmessage=function(e){if(e.data!==me)a.pause()}}catch(e){}
play.addEventListener("click",function(){if(want&&!a.paused||want&&live){want=false;a.pause();draw()}else go()});
a.addEventListener("pause",function(){if(!a.ended){want=false;draw()}state()});
["playing","waiting","seeked","loadedmetadata","durationchange"].forEach(function(n){a.addEventListener(n,draw)});
a.addEventListener("play",function(){want=true;draw();state()});
a.addEventListener("error",function(){if(a.getAttribute("src"))fail()});
a.addEventListener("ended",function(){
  if(live)return tune();
  want=false;draw();state();
  el("next").hidden=!D.list[i+1];
  end.hidden=false;
});
var last=0;
a.addEventListener("timeupdate",function(){draw();if(Math.abs(a.currentTime-last)>=3)state()});
if(!live){
  seek.addEventListener("input",function(){jump(Number(seek.value))});
  el("back").addEventListener("click",function(){jump(at()-15)});
  el("fwd").addEventListener("click",function(){jump(at()+15)});
  el("speed").addEventListener("click",function(){
    var s=[1,1.25,1.5,2],n=s[(s.indexOf(a.defaultPlaybackRate)+1)%s.length];
    a.defaultPlaybackRate=a.playbackRate=n;
    this.textContent=n+"×";this.setAttribute("aria-label","Speed "+n+" times. Change speed");
  });
  el("again").addEventListener("click",function(){end.hidden=true;wait=0;go()});
  el("next").addEventListener("click",function(){pick(i+1)});
  document.querySelectorAll("#list button").forEach(function(b,k){b.addEventListener("click",function(){k===i&&loaded===i&&!a.paused?a.pause():k===i&&loaded===i&&!a.ended?go():pick(k)})});
}
// The site widget (public/widget.js) asks where we are, to carry on after the
// visitor opens another page of that website. It never leaves their browser.
function state(){last=a.currentTime;if(D.widget&&!live&&loaded>=0)up({neon:"state",ep:ep().id,t:Math.floor(a.ended?0:a.currentTime),on:!a.paused&&!a.ended})}
["close","size"].forEach(function(n){var b=el(n);if(b)b.addEventListener("click",function(){if(n==="close"){want=false;a.pause()}up({neon:n})})});
if(D.widget)window.addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.neon==="open"){document.body.classList.toggle("open",!!e.data.on);el("size").setAttribute("aria-label",e.data.on?"Make smaller":"Show all episodes")}});
if(secret){
  up({message:"height",value:D.height,secret:secret});
  window.addEventListener("load",function(){up({message:"height",value:D.height,secret:secret})});
  document.addEventListener("click",function(e){var l=e.target.closest("a");if(l){e.preventDefault();up({message:"link",value:l.href,secret:secret})}});
}
if(D.widget)up({neon:"ready"});
if(live){fetch("/embed/live/now",{credentials:"omit"}).then(function(r){return r.json()}).then(onAir).catch(function(){})}
else{show(D.first||0);wait=D.start||0;draw();if(D.resume)go()}
})();
`;
