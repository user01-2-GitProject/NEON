// The look of the players other websites show, and nothing else. Restyle freely:
// no script reads a class or a color from here. How the players work is in
// lib/embed-script.ts and public/widget.js, which go by id. Two things to keep:
//   - [hidden] stays hidden, and #grip covers the part people drag;
//   - when a part of the floating player gets taller, change EMBED_SIZES too.
//
// One sheet, sent inside the page, so a player is one small file. A player fits
// whatever box it's given: the shape comes from the frame's own width and height.
//
//   bar      up to 100 high: the site widget and very short frames
//   small    narrower than 440: phones and sidebars
//   wide     440 and up: a post
//   tall     narrow, and 440 or more high, with no list: a big cover on top
//
// The floating player (body.w-corner) has three heights: small, .open, and
// .open.queue with the episodes showing.
//
// Colors are shared/brand.json's. Buttons follow app/buttons.css: square, with
// a thin three-tone edge and gold for the light line. Play stays round.
/** The floating player's heights, and the bar's. The website it's on makes the room. */
export const EMBED_SIZES = { compact: 64, open: 196, openWithNext: 232, queue: 420, bar: 60, barExpanded: 84 };

export const EMBED_CSS = `
@font-face{font-family:"NEON Display";src:url(/embed-files/display.woff2) format("woff2");font-weight:700;font-display:swap}
@font-face{font-family:"NEON Body";src:url(/embed-files/body.woff2) format("woff2");font-weight:400 700;font-display:swap}
*{box-sizing:border-box}
[hidden]{display:none!important}
html,body{margin:0;height:100%}
body{background:#183341;color:#F9F2E2;font:400 14px/1.35 "NEON Body",Georgia,serif;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}
a:hover{text-decoration:underline}
:is(a,button,input):focus-visible{outline:2px solid #F6E2A4;outline-offset:1px}
.card{position:relative;display:flex;flex-direction:column;height:100%;min-height:56px;overflow:hidden;border:1px solid #A8895E;background:linear-gradient(160deg,#1E3D4D,#183341 45%,#0F2835)}
.head{position:relative;display:grid;grid-template-columns:84px minmax(0,1fr);grid-template-areas:"art words" "ctl ctl";gap:10px 12px;align-content:center;flex:none;padding:12px}
.solo .head{flex:1}
.art{grid-area:art;display:block;align-self:start;aspect-ratio:1;border:1px solid #A8895E;background:#0F2835}
.art img{display:block;width:100%;height:100%;object-fit:cover}
.words{grid-area:words;min-width:0;padding-right:30px}
.show,.title,.note{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.show{-webkit-line-clamp:1;color:#D9C79A;font-size:13px;font-weight:700;letter-spacing:.04em}
.title{-webkit-line-clamp:2;margin:2px 0 0;padding-bottom:.12em;font:700 18px/1.18 "NEON Display",Georgia,serif;color:#F9F2E2}
.top{display:flex;align-items:center;gap:8px;min-width:0}
.air{flex:none;padding:3px 6px 2px;border:1px solid #6B3A3A;background:#1A2529;color:#8C6A66;font:700 10px/1 "NEON Body",Georgia,serif;letter-spacing:.12em;white-space:nowrap}
.air[data-on=true]{border-color:#F2B8A8;background:#B3202C;color:#FFF3E2;box-shadow:0 0 10px #E0384Acc,inset 0 0 6px #FF8A7A99;text-shadow:0 0 6px #FFD9C9}
.note{-webkit-line-clamp:1;margin:4px 0 0;color:#A9BCD0;font-size:13px}
.said{margin:4px 0 0;color:#F2B8A8;font-size:13px}
.mark{position:absolute;top:10px;right:10px;display:flex;align-items:center;gap:5px;color:#D9C79A;font-size:12px;font-weight:700;letter-spacing:.12em}
.mark img{display:block;width:24px;height:24px;object-fit:contain}
.mark span{display:none}
.ctl{grid-area:ctl;display:flex;align-items:center;gap:8px;min-width:0}
button,.btn{appearance:none;margin:0;font:700 13px/1 "NEON Body",Georgia,serif;cursor:pointer}
.play{display:grid;flex:none;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:linear-gradient(180deg,#E4D3A8,#A8895E);color:#0B2230}
.play:disabled{opacity:.5;cursor:default}
.play.busy{opacity:.7}
.btn,.sq{--face:#214859;--edge:#3D6B80;--lit:#D9C79A;--shade:#071720;display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:0 10px;border:1px solid transparent;border-radius:0;background:linear-gradient(var(--face),var(--face)) padding-box,linear-gradient(to bottom right,var(--lit) 0 42%,var(--edge) 50%,var(--shade) 58%) border-box;color:#F9F2E2}
.btn{white-space:nowrap}
.btn.gold{--face:#D9C79A;--edge:#C2A972;--lit:#F6E2A4;--shade:#7A5C2E;color:#183341}
.btn:hover{text-decoration:none;filter:brightness(1.08)}
.btn:active,.sq:active{--lit:#071720;--shade:#D9C79A}
.sq{display:none;flex:none;min-width:36px;padding:0 6px;font-variant-numeric:tabular-nums}
.time{flex:none;color:#D7D5CB;font-size:12px;font-variant-numeric:tabular-nums}
.seek{-webkit-appearance:none;appearance:none;flex:1;min-width:40px;height:28px;margin:0;background:transparent;cursor:pointer}
.seek::-webkit-slider-runnable-track{height:4px;background:linear-gradient(to right,#D9C79A var(--p,0%),#36586A var(--p,0%))}
.seek::-moz-range-track{height:4px;background:#36586A}
.seek::-moz-range-progress{height:4px;background:#D9C79A}
.seek::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:16px;margin-top:-6px;border:0;border-radius:0;background:#F6E2A4}
.seek::-moz-range-thumb{width:10px;height:16px;border:0;border-radius:0;background:#F6E2A4}
.upnext{display:none;align-items:center;gap:8px;flex:none;width:100%;min-height:36px;padding:0 12px;border:0;border-top:1px solid #A8895E;background:#17323F;color:#D9C79A;font-size:12px;text-align:left}
.upnext span{flex:1;min-width:0;overflow:hidden;color:#F9F2E2;font-weight:400;font-size:13px;line-height:1.3;text-overflow:ellipsis;white-space:nowrap}
.upnext svg{flex:none}
.upnext[aria-expanded=true] svg{transform:rotate(180deg)}
.grip{display:none}
.list{flex:1;min-height:0;margin:0;padding:0;overflow:auto;list-style:none;border-top:1px solid #A8895E;scrollbar-width:thin;scrollbar-color:#A8895E transparent}
.list button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:baseline;width:100%;padding:9px 12px;border:0;border-bottom:1px solid #2B4C5D;background:transparent;color:#F9F2E2;font-size:14px;font-weight:400;line-height:1.3;text-align:left}
.list button:hover{background:#214859}
.list button[aria-current=true]{background:#25485A;box-shadow:inset 3px 0 0 #D9C79A}
.list span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.list small{color:#A9BCD0;font-size:12px;font-variant-numeric:tabular-nums}
.foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;padding:7px 12px;border-top:1px solid #A8895E;color:#A9BCD0;font-size:12px}
.foot a{color:#D9C79A;font-weight:700}
.end{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;background:#122D3A;text-align:center}
.end p{margin:0;font:700 19px/1.2 "NEON Display",Georgia,serif;text-wrap:balance}
.end div{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
.tools{position:absolute;top:0;right:0;z-index:3;display:flex}
.tools button{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;background:transparent;color:#D9C79A}
.open .more{transform:rotate(180deg)}
.w-corner .mark{display:none}
.w-corner .words{padding-right:52px}
.w-corner .upnext{display:flex}
.w-corner:not(.queue) :is(.list,.foot){display:none}
.w-corner:not(.queue) .head{flex:1}
@media (hover:hover) and (pointer:fine){
  .w-corner .grip{display:block;position:absolute;top:0;left:0;right:62px;height:16px;background:radial-gradient(circle,#A8895E 1px,transparent 1.4px) center/6px 6px;-webkit-mask:linear-gradient(#000,#000) center/42px 12px no-repeat;mask:linear-gradient(#000,#000) center/42px 12px no-repeat}
  .w-corner .head{padding-top:18px}
}
.w-bar .tools{top:50%;right:8px;transform:translateY(-50%)}

@media (min-width:320px){.sq.jump{display:inline-flex}}
@media (max-width:359px){.wide-only{display:none}}
@media (min-width:440px){
  .head{grid-template-columns:148px minmax(0,1fr);grid-template-areas:"art words" "art ctl";gap:8px 16px;padding:14px}
  .art{width:148px}
  .words{align-self:start;padding-right:84px}
  .ctl{align-self:end}
  .title{font-size:21px}
  .mark span{display:inline}
  .sq{display:inline-flex}
}
@media (min-width:620px){.head{grid-template-columns:170px minmax(0,1fr)}.art{width:170px}.title{font-size:24px}}
@media (max-width:439px) and (min-height:440px){
  .solo .head{grid-template-columns:minmax(0,1fr);grid-template-areas:"art" "words" "ctl";align-content:start;gap:12px;padding:0 0 12px}
  .solo .art{width:100%;border-width:0 0 1px}
  .solo .words,.solo .ctl{margin:0 14px;padding:0}
  .solo .title{font-size:21px;-webkit-line-clamp:3}
  .solo .note{-webkit-line-clamp:2}
  .solo .mark{padding:3px;background:#183341;border:1px solid #A8895E}
}
@media (max-height:100px){
  .w-bar .card{border-width:1px 0 0}
  .head,.solo .head{flex:1;grid-template-columns:auto auto minmax(0,1fr);grid-template-areas:"ctl art words";gap:10px;align-items:center;align-content:center;padding:5px 70px 5px 10px}
  .art{width:44px}
  .title{font-size:15px;-webkit-line-clamp:1;margin:0}
  .show{font-size:12px}
  .note,.sq,.seek,.time,.list,.foot,.upnext,.said,.ctl .btn{display:none!important}
  .words{align-self:center;padding:0}
  .ctl{align-self:center}
  .mark{top:50%;right:12px;transform:translateY(-50%)}
  .mark span{display:none}
  .w .words{padding:0}
  .w-bar .mark{right:46px}
  .w-bar .head{padding-right:84px}
  .w-corner .tools{top:50%;right:2px;transform:translateY(-50%)}
  .end{flex-direction:row;padding:4px 70px 4px 10px}
  .end p{font-size:15px}
  .w-corner .end :is(p,#next:not([hidden])~#again){display:none}
  .w-corner .end div{flex-wrap:nowrap}
  .air{padding:2px 4px 1px;font-size:9px}
}
@media (max-height:100px) and (hover:hover) and (pointer:fine){
  .w-corner .grip{right:auto;bottom:0;width:16px;height:auto;-webkit-mask:linear-gradient(#000,#000) center/12px 30px no-repeat;mask:linear-gradient(#000,#000) center/12px 30px no-repeat}
  .w-corner :is(.head,.end){padding:5px 62px 5px 18px}
}
@media (max-height:100px) and (min-height:76px) and (min-width:680px){
  .head,.solo .head{grid-template-columns:auto minmax(0,1fr) minmax(260px,42%);grid-template-areas:"art words ctl";gap:14px;padding:6px 78px 6px 14px}
  .art{width:62px}
  .title{font-size:18px}
  .sq{display:inline-flex!important}
  .seek,.time{display:block!important}
}
@media (prefers-reduced-motion:no-preference){.play.busy{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{opacity:.35}}}
`;
