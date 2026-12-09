/* Meshwar in-app motion v3
   The same movement language as landing.html / drivers.html / safety.html, inside the
   app screens: a short cascade as each screen appears, cards that glide in as you
   scroll, a sweep band across section titles, a parallax hero, unrolling publish
   steps, a bounce on the selected tab and a view transition on tab switches.

   Rules kept: transform + opacity only, one-shot, self-cleaning (nothing can stay
   hidden if a callback never runs), nothing blocks scroll or the map, and when the
   device asks for reduced motion everything becomes a short opacity fade instead of
   movement. v3 exists because v2 was too quiet to notice on the home screen and
   vanished completely on phones with Reduce Motion switched on. */
(function () {
  'use strict';
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (!window.MutationObserver) return;
  var calm = !!(reduce && reduce.matches);

  var css = document.createElement('style');
  css.id = 'mw-motion';
  css.textContent = [
    '@keyframes mwUp{from{opacity:0;transform:translate3d(0,22px,0)}to{opacity:1;transform:none}}',
    '@keyframes mwGlide{from{opacity:0;transform:translate3d(22px,0,0)}to{opacity:1;transform:none}}',
    '@keyframes mwHero{from{opacity:0;transform:translate3d(0,26px,0) scale(.986)}to{opacity:1;transform:none}}',
    '@keyframes mwView{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:none}}',
    '@keyframes mwSweep{from{transform:translate3d(-140%,0,0);opacity:.9}to{transform:translate3d(140%,0,0);opacity:0}}',
    '@keyframes mwPop{0%{transform:scale(.8)}60%{transform:scale(1.09)}100%{transform:scale(1)}}',
    '@keyframes mwFade{from{opacity:0}to{opacity:1}}',

    '.mw-up{animation:mwUp .58s cubic-bezier(.22,.61,.36,1) var(--mwd,0ms) backwards}',
    '.mw-glide{animation:mwGlide .52s cubic-bezier(.22,.61,.36,1) var(--mwd,0ms) backwards}',
    '.mw-hero{animation:mwHero .72s cubic-bezier(.22,.61,.36,1) var(--mwd,0ms) both}',
    '.w>section.mw-view{animation:mwView .42s cubic-bezier(.22,.61,.36,1) both}',

    /* hero: decorative layers that drift against the scroll, plus one sheen */
    '.hero{position:relative;overflow:hidden;isolation:isolate}',
    '.hero>.mw-px{position:absolute;pointer-events:none;z-index:0;will-change:transform;contain:layout style}',
    '.hero>.mw-sheen{position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(104deg,transparent 32%,color-mix(in srgb,var(--ac) 18%,transparent) 50%,transparent 68%);transform:translate3d(-130%,0,0);opacity:0}',
    '.hero.mw-sheen-run>.mw-sheen{animation:mwSweep 1.05s cubic-bezier(.4,0,.2,1) .1s}',
    '.hero>*:not(.mw-px):not(.mw-sheen){position:relative;z-index:1}',
    '.hero>.mw-glow{inset-inline-end:-78px;bottom:-104px;width:262px;height:262px;border-radius:50%;background:radial-gradient(circle at 50% 50%,color-mix(in srgb,var(--ac) 36%,transparent),color-mix(in srgb,var(--ac) 10%,transparent) 56%,transparent 72%)}',
    '.hero>.mw-ring{inset-inline-start:-62px;top:-74px;width:206px;height:206px;border-radius:50%;border:22px solid color-mix(in srgb,var(--ac) 15%,transparent)}',
    '.hero>.mw-ring2{inset-inline-start:34px;bottom:-128px;width:176px;height:176px;border-radius:50%;border:13px solid color-mix(in srgb,var(--ac) 11%,transparent)}',

    /* section titles: a light band sweeps across once, never covering the text */
    '.mw-band{position:absolute;inset:-6px -10px;z-index:2;pointer-events:none;overflow:hidden;border-radius:12px}',
    '.mw-band>i{position:absolute;top:0;bottom:0;width:62%;display:block;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--ac) 22%,transparent),transparent);transform:translate3d(-140%,0,0);opacity:0}',
    '.mw-band.in>i{animation:mwSweep .92s cubic-bezier(.4,0,.2,1) .04s}',

    /* the selected tab icon gives a small bounce */
    '.nav button[aria-selected="true"] svg{animation:mwPop .42s cubic-bezier(.34,1.4,.5,1) both}',
    '.btn{transition:transform .12s ease-out}.btn:active:not([disabled]){transform:scale(.97)}',

    /* Reduced motion: no travel, no parallax, no sweep - only a soft fade, so the
       screens still change visibly instead of going completely static. */
    'html.mw-calm .mw-up,html.mw-calm .mw-glide,html.mw-calm .mw-hero,html.mw-calm .mw-view{animation:mwFade .2s ease-out var(--mwd,0ms) both!important}',
    '@media(prefers-reduced-motion:reduce){.mw-band.in>i,.nav button svg{animation:none!important}.btn:active{transform:none}}'
  ].join('');

  function head() {
    if (document.head) document.head.appendChild(css);
    else document.addEventListener('DOMContentLoaded', function () { document.head.appendChild(css); });
  }
  head();

  document.documentElement.classList.add('motion');
  if (calm) document.documentElement.classList.add('mw-calm');

  function anim(el, cls, delay, ms) {
    if (!el || el.nodeType !== 1) return;
    el.style.setProperty('--mwd', (delay || 0) + 'ms');
    el.classList.add(cls);
    var done = function () {
      el.classList.remove(cls);
      el.style.removeProperty('--mwd');
      el.removeEventListener('animationend', done);
    };
    el.addEventListener('animationend', done);
    setTimeout(done, (delay || 0) + (ms || 800));
  }

  /* Elements already on screen animate now in sequence; anything further down waits
     for the scroll observer, so long lists glide in as they are read. */
  var io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        anim(e.target, e.target.getAttribute('data-mwc') || 'mw-up', 0, 760);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
  }
  function watch(el, cls) {
    if (!el) return;
    if (!io) { anim(el, cls, 0, 760); return; }
    el.setAttribute('data-mwc', cls || 'mw-up');
    io.observe(el);
  }
  function visible(el) {
    var r = el.getBoundingClientRect();
    var vh = window.innerHeight || 800;
    return r.height > 0 && r.top < vh * 1.06 && r.bottom > -80;
  }
  function reveal(box, cls, step, max) {
    if (!box) return;
    var kids = box.children, n = 0;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.nodeType !== 1 || k.classList.contains('sk') || k.tagName === 'H2') continue;
      if (visible(k)) {
        if (n < (max || 8)) { anim(k, cls || 'mw-up', n * 55, 760); n++; }
      } else {
        watch(k, cls || 'mw-up');
      }
    }
  }

  var LISTS = ['rides', 'books', 'trip', 'hist', 'prof', 'mine', 'adm', 'stat', 'drvrt', 'vfc'];
  var STILL = { SCRIPT: 1, STYLE: 1, IFRAME: 1, LINK: 1, TEMPLATE: 1 };
  var armed = {};
  function armLists() { for (var i = 0; i < LISTS.length; i++) armed[LISTS[i]] = true; }

  /* A screen assembles itself: every block of the visible section fades and rises in
     order, about 55ms apart, so opening a tab reads as movement rather than a swap. */
  function cascade(sec) {
    if (!sec) return;
    var kids = sec.children, n = 0;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.nodeType !== 1 || STILL[k.tagName]) continue;
      if (k.id === 'mapw' || k.hasAttribute('data-mw-still')) continue;
      if (LISTS.indexOf(k.id) >= 0 && k.children.length) continue;
      if (visible(k)) {
        if (n < 7) { anim(k, 'mw-up', n * 55, 720); n++; }
      } else {
        watch(k, 'mw-up');
      }
    }
  }

  /* ---------- hero: parallax layers ---------- */
  var hero = document.querySelector('#v1 .hero') || document.querySelector('.hero');
  var layers = [];
  var pxOn = false, pxTick = false;

  function pxDraw() {
    pxTick = false;
    if (!pxOn || calm || !hero || !layers.length) return;
    if (hero.offsetParent === null) return;
    var r = hero.getBoundingClientRect();
    var vh = window.innerHeight || 640;
    var p = (vh - r.top) / (vh + r.height);
    p = p < 0 ? 0 : (p > 1 ? 1 : p);
    var mid = (p - 0.5) * 2;
    var amp = window.innerWidth < 760 ? 130 : 250;
    for (var i = 0; i < layers.length; i++) {
      layers[i].el.style.transform = 'translate3d(0,' + (mid * layers[i].sp * amp).toFixed(2) + 'px,0)';
    }
  }
  function pxReq() {
    if (!pxTick && pxOn) {
      pxTick = true;
      if (window.requestAnimationFrame) requestAnimationFrame(pxDraw);
      else setTimeout(pxDraw, 16);
    }
  }

  function buildHero() {
    if (!hero || hero.getAttribute('data-mw-hero')) return;
    hero.setAttribute('data-mw-hero', '1');
    var specs = [['mw-ring', '-0.7'], ['mw-glow', '0.95'], ['mw-ring2', '0.5']];
    for (var i = 0; i < specs.length; i++) {
      var s = document.createElement('span');
      s.className = 'mw-px ' + specs[i][0];
      s.setAttribute('aria-hidden', 'true');
      hero.insertBefore(s, hero.firstChild);
      layers.push({ el: s, sp: parseFloat(specs[i][1]) });
    }
    var sh = document.createElement('span');
    sh.className = 'mw-px mw-sheen';
    sh.setAttribute('aria-hidden', 'true');
    hero.insertBefore(sh, hero.firstChild);
    if (calm) return;
    if ('IntersectionObserver' in window && window.requestAnimationFrame) {
      new IntersectionObserver(function (list) {
        pxOn = !!list[0].isIntersecting;
        if (pxOn) pxReq();
      }, { rootMargin: '200px 0px' }).observe(hero);
    } else {
      pxOn = true;
    }
    window.addEventListener('scroll', pxReq, { passive: true });
    window.addEventListener('resize', pxReq, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(pxReq, 180); });
  }

  function heroIn() {
    if (!hero) return;
    buildHero();
    anim(hero, 'mw-hero', 0, 900);
    if (!calm) {
      hero.classList.add('mw-sheen-run');
      setTimeout(function () { hero.classList.remove('mw-sheen-run'); }, 1600);
      pxReq();
    }
  }

  /* ---------- section titles: sweep band ---------- */
  function bands(root) {
    var hs = (root || document).querySelectorAll('.w h2');
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      if (h.getAttribute('data-mw-band')) continue;
      h.setAttribute('data-mw-band', '1');
      var b = document.createElement('span');
      b.className = 'mw-band';
      b.setAttribute('aria-hidden', 'true');
      b.appendChild(document.createElement('i'));
      h.appendChild(b);
      if (!io) { b.classList.add('in'); continue; }
      new IntersectionObserver(function (list, obs) {
        if (!list[0].isIntersecting) return;
        obs.unobserve(list[0].target);
        list[0].target.classList.add('in');
      }, { rootMargin: '0px 0px -4% 0px' }).observe(b);
    }
  }

  /* ---------- publish steps unroll ---------- */
  function steps() {
    var ps = document.querySelectorAll('#v2 .ps');
    for (var i = 0; i < ps.length; i++) {
      (function (panel) {
        var was = panel.classList.contains('on');
        new MutationObserver(function () {
          var on = panel.classList.contains('on');
          if (on && !was) reveal(panel, 'mw-up', 60, 7);
          was = on;
        }).observe(panel, { attributes: true, attributeFilter: ['class'] });
      })(ps[i]);
    }
  }

  /* ---------- first paint of a view ---------- */
  function enterView(sec) {
    if (!sec) return;
    anim(sec, 'mw-view', 0, 560);
    var lists = sec.querySelectorAll('[id]');
    for (var i = 0; i < lists.length; i++) {
      if (LISTS.indexOf(lists[i].id) < 0 || !lists[i].children.length) continue;
      armed[lists[i].id] = false;
      reveal(lists[i], 'mw-up', 55, 8);
    }
    cascade(sec);
    if (sec.id === 'v1') heroIn();
  }
  function activeSection() {
    var secs = document.querySelectorAll('.w>section');
    for (var i = 0; i < secs.length; i++) if (!secs[i].hidden) return secs[i];
    return document.getElementById('v1');
  }

  function init() {
    bands(document);
    steps();

    var lo = new MutationObserver(function (ms) {
      var seen = {};
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i], id = m.target.id;
        if (!id || seen[id] || !armed[id] || !m.addedNodes.length) continue;
        seen[id] = 1;
        armed[id] = false;
        (function (box) { requestAnimationFrame(function () { reveal(box, 'mw-up', 55, 8); }); })(m.target);
      }
    });
    for (var i = 0; i < LISTS.length; i++) {
      var e = document.getElementById(LISTS[i]);
      if (e) lo.observe(e, { childList: true });
    }

    var vo = new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var s = ms[i].target;
        if (ms[i].attributeName === 'hidden' && !s.hidden && /^v\d$/.test(s.id)) {
          armLists();
          enterView(s);
        }
      }
    });
    for (var n = 1; n <= 6; n++) {
      var sec = document.getElementById('v' + n);
      if (sec) vo.observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    }

    var bk = document.getElementById('bk');
    if (bk) {
      var open = false;
      new MutationObserver(function () {
        if (!bk.firstElementChild) { open = false; return; }
        if (!open) { open = true; anim(bk.firstElementChild, 'mw-up', 0, 500); }
      }).observe(bk, { childList: true });
    }

    /* Coming back to the app from the background is the moment the user looks at the
       screen again: give the open screen one short entrance instead of a frozen page. */
    var leftAt = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { leftAt = Date.now(); return; }
      if (!leftAt || Date.now() - leftAt < 2500) return;
      leftAt = 0;
      var sec = activeSection();
      if (sec) {
        anim(sec, 'mw-view', 0, 520);
        if (sec.id === 'v1') heroIn();
      }
    });

    if (reduce && reduce.addEventListener) {
      reduce.addEventListener('change', function (e) {
        calm = !!e.matches;
        document.documentElement.classList.toggle('mw-calm', calm);
        if (calm) {
          pxOn = false;
          for (var j = 0; j < layers.length; j++) layers[j].el.style.transform = '';
        } else {
          pxReq();
        }
      });
    }
  }

  /* The app sits behind its loading splash for the first moment; start the entrance
     when the splash leaves, so the movement is actually seen. */
  function start() {
    armLists();
    init();
    enterView(activeSection());
  }
  function whenReady() {
    var sp = document.getElementById('sp');
    if (!sp) { start(); return; }
    var done = false;
    var go = function () {
      if (done) return;
      done = true;
      setTimeout(start, 60);
    };
    new MutationObserver(function () {
      if (!document.getElementById('sp')) go();
    }).observe(document.body, { childList: true });
    /* app.js raises this as the splash starts to clear, so the first screen
       assembles under the fading splash instead of after it. */
    document.addEventListener('mw:reveal', go);
    setTimeout(go, 2600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenReady);
  else whenReady();
})();
