/* Meshwar in-app motion: opacity/transform only, one-shot, skipped under Reduce Motion. */
(function(){
  'use strict';
  var mq=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
  if(!window.MutationObserver||(mq&&mq.matches))return;
  var css=document.createElement('style');
  css.textContent=
  '@keyframes mwUp{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:none}}'+
  '@keyframes mwFade{from{opacity:0;transform:translate3d(0,8px,0)}to{opacity:1;transform:none}}'+
  '@keyframes mwSheet{from{opacity:0;transform:translate3d(0,22px,0)}to{opacity:1;transform:none}}'+
  '.mw-up{animation:mwUp .38s cubic-bezier(.22,.8,.3,1) backwards;animation-delay:var(--mwd,0ms)}'+
  '.mw-fade{animation:mwFade .26s ease-out backwards}'+
  '.mw-sheet{animation:mwSheet .3s cubic-bezier(.22,.8,.3,1) backwards}'+
  '.btn{transition:transform .12s ease-out}.btn:active:not([disabled]){transform:scale(.97)}'+
  '@media(prefers-reduced-motion:reduce){.mw-up,.mw-fade,.mw-sheet{animation:none}.btn:active{transform:none}}';
  document.head.appendChild(css);

  function run(el,cls,delay){
    if(!el||el.nodeType!==1)return;
    el.style.setProperty('--mwd',delay+'ms');
    el.classList.add(cls);
    var done=function(){el.classList.remove(cls);el.style.removeProperty('--mwd');el.removeEventListener('animationend',done)};
    el.addEventListener('animationend',done);
    setTimeout(done,delay+700);
  }
  function stagger(box){
    var kids=box.children,n=0,vh=window.innerHeight||800;
    for(var i=0;i<kids.length&&n<8;i++){
      var r=kids[i].getBoundingClientRect();
      if(r.bottom<0||r.top>vh)continue;
      run(kids[i],'mw-up',n*45);n++;
    }
  }
  var LISTS=['rides','books','trip','hist','prof','mine','adm'];
  var armed={};
  /* A list animates when it first fills after a view switch, never on later silent re-renders. */
  function arm(){LISTS.forEach(function(id){armed[id]=true});}
  var lo=new MutationObserver(function(ms){
    var seen={};
    ms.forEach(function(m){var id=m.target.id;if(armed[id]&&!seen[id]&&m.addedNodes.length){seen[id]=1;armed[id]=false;
      var t=m.target;requestAnimationFrame(function(){stagger(t)})}});
  });
  function init(){
    LISTS.forEach(function(id){var e=document.getElementById(id);if(e){lo.observe(e,{childList:true});}});
    arm();
    var vo=new MutationObserver(function(ms){
      ms.forEach(function(m){
        var s=m.target;
        if(m.attributeName==='hidden'&&!s.hidden&&/^v\d$/.test(s.id)){
          arm();run(s,'mw-fade',0);
          Array.prototype.forEach.call(s.querySelectorAll('[id]'),function(c){if(LISTS.indexOf(c.id)>-1&&c.children.length){armed[c.id]=false;stagger(c)}});
        }
      });
    });
    for(var i=1;i<=6;i++){var s=document.getElementById('v'+i);if(s)vo.observe(s,{attributes:true,attributeFilter:['hidden']});}
    var bk=document.getElementById('bk');
    var open=false;
    if(bk)new MutationObserver(function(){
      if(!bk.firstElementChild){open=false;return}
      if(!open){open=true;run(bk.firstElementChild,'mw-sheet',0)}
    }).observe(bk,{childList:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
