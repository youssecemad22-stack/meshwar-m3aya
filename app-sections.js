/* مشوار معايا — أقسام داخل التطبيق
   نفس محتوى safety.html وdrivers.html وareas.html، لكن داخل شاشات التطبيق نفسها:
   قسم الأمان (الميثاق، وما يحدث بعد البلاغ، وأرقام الطوارئ)، ودليل الكابتن،
   ومتصفح المناطق ونقاط التجمع. يستخدم شريط الأوراق الموجود (#bk)، وبيانات المناطق
   ونقاط التجمع الموجودة في التطبيق (AREAS / MPS / GOV)، ودالة pks() حتى يبدأ
   اختيار نقطة التجمع بحثًا حقيقيًا في الشاشة الرئيسية.
   الحركة: نفس لغة landing.html وdrivers.html — هيرو متحرك مع السكرول، كروت تطلع
   ورا بعضها، شريط نور على العناوين، وخطوات تتفتح بالتتابع. transform وopacity فقط،
   مرة واحدة، وتتحترم إعداد تقليل الحركة. */
(function () {
  'use strict';

  var AREAS_L = (typeof AREAS !== 'undefined' && AREAS) || [];
  var MPS_L = (typeof MPS !== 'undefined' && MPS) || {};
  var bk = document.getElementById('bk');
  if (!bk || !AREAS_L.length) return;

  var CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  var MWA = { q: '', g: 'all' };
  var REDUCE = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (REDUCE && REDUCE.matches) document.documentElement.classList.add('mw-calm');

  function icon(name) { return typeof uiIcon === 'function' ? uiIcon(name) : ''; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function govOf(a) { var n = AREAS_L[a] && AREAS_L[a][0]; return (typeof GOV !== 'undefined' && GOV && GOV[n]) || ''; }
  function points(a) { return MPS_L[a] || []; }
  function motionOn() { return !(REDUCE && REDUCE.matches); }
  function totalPoints() { var n = 0; for (var a = 0; a < AREAS_L.length; a++) n += points(a).length; return n; }

  /* ---------- styles ---------- */
  function styles() {
    if (document.getElementById('mw-sec-css')) return;
    var s = document.createElement('style');
    s.id = 'mw-sec-css';
    s.textContent = [
      /* motion */
      '@keyframes mwRise{from{opacity:0;transform:translate3d(0,20px,0)}to{opacity:1;transform:none}}',
      '@keyframes mwGlide{from{opacity:0;transform:translate3d(18px,0,0)}to{opacity:1;transform:none}}',
      '@keyframes mwHeroIn{from{opacity:0;transform:translate3d(0,16px,0) scale(.99)}to{opacity:1;transform:none}}',
      '@keyframes mwSweep{from{transform:translate3d(-140%,0,0);opacity:.9}to{transform:translate3d(140%,0,0);opacity:0}}',
      '@keyframes mwCalmIn{from{opacity:0}to{opacity:1}}',
      '.mw-rise{animation:mwRise .56s cubic-bezier(.22,.61,.36,1) var(--mwd,0ms) backwards}',
      '.mw-glide{animation:mwGlide .5s cubic-bezier(.22,.61,.36,1) var(--mwd,0ms) backwards}',
      '.mw-heroin{animation:mwHeroIn .62s cubic-bezier(.22,.61,.36,1) both}',
      /* hero */
      '.mwsheet{display:block}',
      '.mwsheet>*+*{margin-top:8px}',
      '.mwhero{position:relative;overflow:hidden;border-radius:18px;background:#0B4F4A;color:#fff;padding:14px 15px 16px;margin:0 0 6px;isolation:isolate}',
      '.mwhero .mwpx{position:absolute;pointer-events:none;z-index:0;will-change:transform}',
      '.mwhero .mwpx-g{inset-inline-end:-70px;top:-90px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle at 50% 50%,rgba(169,242,210,.32),rgba(169,242,210,0) 70%)}',
      '.mwhero .mwpx-r{inset-inline-start:-64px;bottom:-104px;width:190px;height:190px;border-radius:50%;border:20px solid rgba(255,255,255,.07)}',
      '.mwhero .mwpx-r2{inset-inline-start:64px;top:-118px;width:150px;height:150px;border-radius:50%;border:12px solid rgba(255,255,255,.05)}',
      '.mwhero-in{position:relative;z-index:1;display:flex;flex-direction:column;gap:7px}',
      '.mwhero .row{align-items:center}',
      '.mwhero .eyebrow{font-size:11.5px;font-weight:800;color:#A9F2D2}',
      '.mwhero h2{margin:0;font-size:20px;line-height:1.55;color:#fff}',
      '.mwhero p{margin:0;font-size:12.5px;color:#cdeee1;line-height:1.85}',
      '.mwhero .mwstats{display:flex;gap:6px;flex-wrap:wrap}',
      '.mwhero .mwstats span{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:800;color:#eafff6}',
      '.mwhero .btn.g{border-color:rgba(255,255,255,.34);color:#fff;background:transparent;min-height:34px;font-size:13px;padding:0 12px}',
      /* rows and lists */
      '.mwrow{display:flex;flex-direction:row;align-items:center;gap:10px;width:100%;text-align:start;cursor:pointer;font:inherit;color:inherit}',
      '.mwric{width:38px;height:38px;border-radius:11px;background:var(--soft);color:var(--ac);display:flex;align-items:center;justify-content:center;flex:none}',
      '.mwric .ico{width:20px;height:20px}',
      '.mwr{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}',
      '.mwr b{font-size:15px;font-weight:700}',
      '.mwr small,.mwr .mu{font-size:12.5px;line-height:1.6;color:var(--mu);font-weight:400}',
      '.mwrar{flex:none;color:var(--mu);display:flex;align-items:center}',
      '.mwrar svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}',
      '.mwlist{display:flex;flex-direction:column;gap:6px}',
      '.mwlist>button{display:flex;align-items:center;gap:10px;width:100%;text-align:start;background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:9px 11px;min-height:52px;font:inherit;color:inherit;cursor:pointer;transition:transform .12s}',
      '.mwlist>button:active{transform:scale(.99)}',
      '.mwlist.plain>button{background:var(--soft);border-color:transparent}',
      /* search + filters */
      '.mwsrch{position:relative}',
      '.mwsrch input{padding-inline-start:40px}',
      '.mwsrch>svg{position:absolute;inset-inline-start:13px;top:50%;transform:translateY(-50%);width:18px;height:18px;fill:none;stroke:var(--mu);stroke-width:2.2;stroke-linecap:round;pointer-events:none}',
      '.mwhero .mwsrch input{border:0;box-shadow:0 10px 22px rgba(0,0,0,.18);font-size:14px}',
      '.mwhero .mwsrch>svg{stroke:#8aa197}',
      '.mwchips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}',
      '.mwchips::-webkit-scrollbar{display:none}',
      '.mwchips button{flex:none;border:1px solid var(--bd);background:var(--card);color:var(--tx);border-radius:999px;padding:0 13px;min-height:36px;font:700 13px Cairo,sans-serif;cursor:pointer;transition:background .2s,color .2s,border-color .2s,transform .15s}',
      '.mwchips button:active{transform:scale(.96)}',
      '.mwchips button[aria-pressed="true"]{background:var(--ac);border-color:var(--ac);color:var(--on)}',
      '.mwcount{font-size:12.5px;font-weight:700;color:var(--mu)}',
      /* area cards */
      '.mwgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
      '@media(min-width:520px){.mwgrid{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      '.mwac{min-width:0;display:flex;flex-direction:column;gap:1px;text-align:start;background:var(--card);border:1px solid var(--bd);border-radius:13px;padding:9px 11px;min-height:62px;font:inherit;color:inherit;cursor:pointer;transition:transform .14s,border-color .2s,box-shadow .2s}',
      '.mwac:active{transform:scale(.98)}',
      '@media(hover:hover){.mwac:hover{border-color:var(--ac);box-shadow:0 8px 18px rgba(11,79,74,.10)}}',
      '.mwac b{font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.mwac small{font-size:11px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}',
      '.mwac i{font-style:normal;font-size:11px;font-weight:700;color:var(--ac);margin-top:3px}',
      /* text blocks */
      '.mwnote{font-size:12.5px;color:var(--mu);line-height:1.9;margin:0}',
      '.mwblock{background:var(--soft);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:3px}',
      '.mwblock b{font-size:14px;font-weight:700}',
      '.mwblock span{font-size:12.5px;color:var(--mu);line-height:1.9}',
      '.mwsec{position:relative;display:block;font-size:13px;font-weight:800;color:var(--mu);margin:4px 0 0}',
      '.mwband{position:absolute;inset:-5px -9px;z-index:2;pointer-events:none;overflow:hidden;border-radius:10px}',
      '.mwband>i{position:absolute;top:0;bottom:0;width:62%;display:block;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--ac) 22%,transparent),transparent);transform:translate3d(-140%,0,0);opacity:0}',
      '.mwband.in>i{animation:mwSweep .9s cubic-bezier(.4,0,.2,1) .04s}',
      /* steps */
      '.mwsteps{display:flex;flex-direction:column;gap:9px}',
      '.mwstep{display:flex;gap:10px;align-items:flex-start}',
      '.mwstep .n{flex:none;width:26px;height:26px;border-radius:50%;background:var(--soft);color:var(--ac);display:flex;align-items:center;justify-content:center;font:800 13px Cairo,sans-serif;margin-top:2px}',
      '.mwstep b{display:block;font-size:13.5px;font-weight:700}',
      '.mwstep span.t{font-size:12.5px;color:var(--mu);line-height:1.9}',
      /* money example */
      '.mwpay{background:var(--soft);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:5px}',
      '.mwpay .r{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13.5px}',
      '.mwpay .r.net{font-weight:800;color:var(--ac);border-top:1px dashed var(--bd);padding-top:5px}',
      /* emergency */
      '.mwemg{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.mwemg a{display:flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;background:#B91C1C;color:#fff;border-radius:12px;min-height:46px;font:700 15px Cairo,sans-serif}',
      '.mwemg a:active{transform:scale(.98)}',
      'html.mw-calm .mw-rise,html.mw-calm .mw-glide,html.mw-calm .mw-heroin{animation:mwCalmIn .2s ease-out var(--mwd,0ms) both!important}'
    ].join('');
    document.head.appendChild(s);
  }

  /* ---------- motion helpers (transform/opacity only, one-shot, self-cleaning) ---------- */
  function rise(el, delay) {
    if (!el) return;
    el.style.setProperty('--mwd', (delay || 0) + 'ms');
    el.classList.add('mw-rise');
    var done = function () {
      el.classList.remove('mw-rise');
      el.style.removeProperty('--mwd');
      el.removeEventListener('animationend', done);
    };
    el.addEventListener('animationend', done);
    setTimeout(done, (delay || 0) + 900);
  }

  /* Cards rise in sequence as they come into view inside the sheet, so a long
     list keeps moving instead of animating everything at once. */
  function revealIn(scope, sel, step, root) {
    if (!scope) return;
    var items = [].slice.call(scope.querySelectorAll(sel));
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      for (var i = 0; i < items.length; i++) rise(items[i], Math.min(i, 8) * step);
      return;
    }
    var io = new IntersectionObserver(function (list) {
      var n = 0;
      for (var j = 0; j < list.length; j++) {
        var e = list[j];
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        rise(e.target, Math.min(n++, 8) * step);
      }
    }, { root: root || null, rootMargin: '0px 0px -6% 0px', threshold: 0 });
    for (var k = 0; k < items.length; k++) io.observe(items[k]);
  }

  /* Section headings get one light band sweeping across, never over the text. */
  function bands(scope, root) {
    var hs = scope.querySelectorAll('.mwsec');
    if (!hs.length) return;
    if (!motionOn() || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (!list[i].isIntersecting) continue;
        io.unobserve(list[i].target);
        list[i].target.classList.add('in');
      }
    }, { root: root || null, rootMargin: '0px 0px -4% 0px', threshold: 0 });
    for (var j = 0; j < hs.length; j++) {
      var h = hs[j];
      if (h.querySelector('.mwband')) continue;
      var b = document.createElement('span');
      b.className = 'mwband';
      b.setAttribute('aria-hidden', 'true');
      b.appendChild(document.createElement('i'));
      h.appendChild(b);
      io.observe(b);
    }
  }

  /* Hero layers drift against the sheet's own scroll. */
  function parallax(scroller, hero) {
    if (!scroller || !hero || !motionOn()) return;
    var layers = [].slice.call(hero.querySelectorAll('.mwpx'));
    if (!layers.length) return;
    var tick = false;
    var draw = function () {
      tick = false;
      if (!scroller.isConnected) return;
      var st = scroller.scrollTop || 0;
      var amp = [0.16, -0.1, 0.07];
      for (var i = 0; i < layers.length; i++) {
        layers[i].style.transform = 'translate3d(0,' + (st * (amp[i] || 0.1)).toFixed(2) + 'px,0)';
      }
    };
    scroller.addEventListener('scroll', function () {
      if (tick) return;
      tick = true;
      if (window.requestAnimationFrame) requestAnimationFrame(draw); else setTimeout(draw, 16);
    }, { passive: true });
    draw();
  }

  /* ---------- sheet ---------- */
  function panel(hero, body) {
    if (typeof closeBk === 'function') closeBk(); else bk.innerHTML = '';
    bk.innerHTML = '<div class="card mwsheet" style="max-height:88dvh;overflow:auto;gap:8px">' + hero + body + '</div>';
    var sc = bk.firstElementChild;
    var h = sc.querySelector('.mwhero');
    if (h) {
      h.classList.add('mw-heroin');
      parallax(sc, h);
    }
    revealIn(sc, '.mw-rise-target', 45, sc);
    bands(sc, sc);
    return sc;
  }

  function heroHTML(tag, title, sub, stats, extra) {
    return '<div class="mwhero">' +
      '<span class="mwpx mwpx-g" aria-hidden="true"></span><span class="mwpx mwpx-r" aria-hidden="true"></span><span class="mwpx mwpx-r2" aria-hidden="true"></span>' +
      '<div class="mwhero-in">' +
      '<div class="row"><span class="eyebrow">' + tag + '</span><button class="btn g" onclick="closeBk()">إغلاق</button></div>' +
      '<h2>' + title + '</h2>' +
      (sub ? '<p>' + sub + '</p>' : '') +
      (stats && stats.length ? '<div class="mwstats">' + stats.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' : '') +
      (extra || '') +
      '</div></div>';
  }

  /* ---------- areas ---------- */
  function areas() {
    MWA = { q: '', g: 'all' };
    styles();
    var sc = panel(
      heroHTML('المناطق ونقاط التجمع', 'اختر منطقتك',
        'لكل منطقة نقاط تجمع معروفة. اختر منطقتك، ثم نقطة التجمع التي ستركب منها، ونعرض لك المشاوير المتاحة من هناك.',
        [AREAS_L.length + ' منطقة', totalPoints() + ' نقطة تجمع', 'القاهرة والجيزة'],
        '<div class="mwsrch">' + icon('search') + '<input id="mwaq" type="search" inputmode="search" autocomplete="off" placeholder="ابحث باسم المنطقة أو نقطة التجمع" aria-label="بحث في المناطق" oninput="mwAreasFilter()"></div>'),
      '<div class="mwchips" id="mwachips" role="group" aria-label="تصفية حسب المحافظة"></div>' +
      '<span class="mwcount" id="mwacount" role="status"></span>' +
      '<div class="mwgrid" id="mwagrid"></div>');
    areasFilter();
    return sc;
  }

  function areasFilter() {
    var inp = document.getElementById('mwaq');
    if (inp) MWA.q = String(inp.value || '').trim();
    var q = MWA.q, ql = q.toLowerCase();
    var counts = { all: 0, 'القاهرة': 0, 'الجيزة': 0 }, hits = [];
    for (var a = 0; a < AREAS_L.length; a++) {
      var name = AREAS_L[a][0], en = AREAS_L[a][1] || '', pts = points(a);
      var ok = !q || (typeof uiPlaceMatch === 'function' ? uiPlaceMatch(name, q) : name.indexOf(q) > -1)
        || (en && en.toLowerCase().indexOf(ql) > -1)
        || pts.some(function (p) { return (typeof uiPlaceMatch === 'function' ? uiPlaceMatch(p[0], q) : p[0].indexOf(q) > -1); });
      if (!ok) continue;
      counts.all++;
      var g = govOf(a);
      if (counts[g] !== undefined) counts[g]++;
      hits.push({ a: a, name: name, en: en, n: pts.length, g: g });
    }
    var chips = document.getElementById('mwachips');
    if (chips) {
      chips.innerHTML = [['all', 'الكل'], ['القاهرة', 'القاهرة'], ['الجيزة', 'الجيزة']].map(function (x) {
        return '<button type="button" aria-pressed="' + (MWA.g === x[0]) + '" onclick="mwAreasGov(\'' + x[0] + '\')">' + x[1] + ' · ' + (counts[x[0]] || 0) + '</button>';
      }).join('');
    }
    var list = MWA.g === 'all' ? hits : hits.filter(function (r) { return r.g === MWA.g; });
    var grid = document.getElementById('mwagrid');
    if (grid) {
      grid.innerHTML = list.length ? list.map(function (r) {
        return '<button type="button" class="mwac" onclick="mwAreaOpen(' + r.a + ')"><b>' + esc(r.name) + '</b><small>' + esc(r.en) + '</small><i>' + r.n + ' نقطة تجمع</i></button>';
      }).join('') : '<p class="mwnote">لا توجد منطقة بهذا الاسم. جرّب اسمًا آخر أو اسم نقطة تجمع قريبة.</p>';
      var sc = grid.closest('.mwsheet');
      revealIn(grid, '.mwac', 35, sc);
    }
    var c = document.getElementById('mwacount');
    if (c) c.textContent = list.length + ' منطقة';
  }

  function areasGov(g) {
    MWA.g = g;
    var inp = document.getElementById('mwaq');
    if (inp) MWA.q = String(inp.value || '').trim();
    areasFilter();
  }

  function areaOpen(a) {
    styles();
    var name = AREAS_L[a][0], en = AREAS_L[a][1] || '', pts = points(a);
    var rows = pts.map(function (p, j) {
      return '<button type="button" class="mw-rise-target" onclick="mwPick(' + mpid(a, j, 1) + ')"><span class="mwric">' + icon('pin') + '</span><span class="mwr"><b>' + esc(p[0]) + '</b><small>' + esc(p[1] || '') + '</small></span></button>';
    }).join('');
    panel(
      heroHTML('نقاط التجمع' + (en ? ' · ' + esc(en) : ''), esc(name),
        'هذه المعالم للقاء والتنسيق. اتفق مع الكابتن على مكان آمن ومسموح بالوقوف عنده.',
        [pts.length + ' نقطة تجمع'],
        ''),
      '<div class="mwlist">' +
      '<button type="button" onclick="mwPick(' + (100 + a) + ',1)"><span class="mwric">' + icon('pin') + '</span><span class="mwr"><b>أي نقطة في ' + esc(name) + '</b><small>اتفقوا على أقرب مكان مناسب على الطريق</small></span></button>' +
      rows + '</div>' +
      '<button class="btn" onclick="mwPick(' + (100 + a) + ',1)">ابحث عن مشوار من ' + esc(name) + '</button>' +
      '<button class="btn g" onclick="mwAreas()">كل المناطق</button>');
  }

  /* Choosing a point reuses the app's own picker: it sets the pickup point,
     remembers it and refreshes the ride list on the search screen. */
  function pick(id, area) {
    if (typeof pks !== 'function') return;
    pks(1, id, area ? 1 : 0);
    if (typeof tab === 'function') tab(1);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    var n = (typeof PTS !== 'undefined' && PTS[id]) || '';
    if (n && typeof toast === 'function') toast('هنعرض لك المشاوير من ' + n);
  }

  /* ---------- safety ---------- */
  function safety() {
    styles();
    var rate = (typeof ratePct === 'function' ? ratePct() : 15);
    panel(
      heroHTML('الأمان', 'الأمان في مشوار معايا',
        'التطبيق يربط راكبًا بكابتن متجهين إلى الطريق نفسه. الأمان مسؤولية ثلاثة أطراف: الراكب، والكابتن، والتطبيق.',
        ['122 الشرطة', '123 الإسعاف'], ''),
      '<span class="mwsec">التزامات الأطراف الثلاثة</span>' +
      '<div class="mwblock mw-rise-target"><b>الراكب يلتزم</b><span>يحجز مقعدًا سيركبه فعلًا، وينتظر في نقطة التجمع المتفق عليها، ويسلّم الكابتن كود التأكيد، ويقيّم الرحلة بصراحة. تكرار الغياب عن الحجز يعرّض الحساب لإنذار ثم إيقاف مؤقت.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>الكابتن يلتزم</b><span>يكتب بيانات سيارته الحقيقية، ويرفع رخصته وبطاقته للمراجعة، وينشر مشاوير سينفذها فعلًا، ويحترم نقاط التجمع والمواعيد. شارة «موثّق» لا تظهر إلا بعد موافقة الإدارة.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>مشوار معايا يلتزم</b><span>يراجع مستندات الكباتن يدويًا، ويحفظ خصوصية بياناتك، ويستقبل بلاغاتك بخصوصية ويراجعها، ويوفر محادثة وتقييمات وكود تأكيد داخل التطبيق.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>مشاوير للسيدات فقط</b><span>هناك مشاوير مخصصة للسيدات (كابتن وراكبات)، وتُفلتر بزر واحد من الشاشة الرئيسية.</span></div>' +
      '<span class="mwsec">ما يحدث بعد أي بلاغ</span>' +
      '<div class="mwsteps">' +
      '<div class="mwstep mw-rise-target"><span class="n">1</span><span><b>أرسل البلاغ من داخل التطبيق</b><span class="t">من تفاصيل الرحلة أو من «مشكلة أو استفسار» في حسابي. البلاغ خاص ولا يظهر للطرف الآخر.</span></span></div>' +
      '<div class="mwstep mw-rise-target"><span class="n">2</span><span><b>الإدارة تراجعه</b><span class="t">نقرأ البلاغ ونراجع بيانات الحجز والمحادثة. وقت الرد غير مضمون، وإذا كان الأمر عاجلًا اتصل بالطوارئ أولًا.</span></span></div>' +
      '<div class="mwstep mw-rise-target"><span class="n">3</span><span><b>إجراء على الحساب إذا لزم</b><span class="t">قد نرسل إنذارًا أو نوقف الحساب مؤقتًا. وإذا كان الأمر جريمة، أبلغ الشرطة بنفسك، ونتعاون بالبيانات المتاحة لدينا في حدود القانون.</span></span></div>' +
      '</div>' +
      '<span class="mwsec">في الطوارئ</span>' +
      '<div class="mwemg mw-rise-target"><a href="tel:122">الشرطة · 122</a><a href="tel:123">الإسعاف · 123</a></div>' +
      '<button class="btn sos mw-rise-target" onclick="emergency()">طوارئ ومشاركة موقعي</button>' +
      '<p class="mwnote">مشوار معايا ليس خدمة نجدة، ولا يتتبع الرحلة بشكل مستمر. مشاركة الموقع لقطة وقت الإرسال، وليس تتبعًا مباشرًا.</p>' +
      '<div class="mwlist plain">' +
      '<button type="button" class="mw-rise-target" onclick="reportTrip(null)"><span class="mwric">' + icon('help') + '</span><span class="mwr"><b>بلّغ عن مشكلة</b><small>بلاغ خاص للإدارة، لا يظهر للطرف الآخر</small></span></button>' +
      '<button type="button" class="mw-rise-target" onclick="myReports()"><span class="mwric">' + icon('shield') + '</span><span class="mwr"><b>تابع بلاغاتك</b><small>حالة كل بلاغ أرسلته</small></span></button>' +
      '</div>' +
      '<p class="mwnote">عمولة التطبيق ' + rate + '٪ من سعر كل راكب، وتُخصم من رصيد الكابتن فقط.</p>');
  }

  /* ---------- captain guide ---------- */
  function captain() {
    styles();
    var rate = (typeof ratePct === 'function' ? ratePct() : 15);
    var gross = 135, fee = Math.round(45 * rate / 100) * 3, net = gross - fee;
    var faq = [
      ['ما المستندات المطلوبة؟', 'رخصة القيادة والبطاقة القومية للمراجعة، ورخصة السيارة اختيارية. وبيانات السيارة: الموديل واللون ورقم اللوحة.'],
      ['الموافقة تستغرق كم من الوقت؟', 'الإدارة تراجع المستندات يدويًا. وقت المراجعة غير مضمون، وشارة «موثّق» لا تظهر إلا بعد الموافقة.'],
      ['هل أنا موظف لدى مشوار معايا؟', 'لا. الكابتن ليس موظفًا عندنا. أنت صاحب سيارتك، وأنت الذي يحدد طريقك وموعدك وسعرك، والتطبيق يربطك بالركاب فقط.'],
      ['هل يجب أن أغيّر طريقي؟', 'لا. اختر نقاط تجمع مناسبة على طريقك، وحدد مواعيد واقعية. لا تتفق على تفاصيل حساسة في مجموعات عامة.'],
      ['بياناتي تظهر لمن؟', 'اسمك والسيارة واللوحة تظهر مع مشوارك. رصيدك وكود دعوتك خاصان بحسابك، وصور المستندات لك وللإدارة فقط.'],
      ['هل التوثيق مطلوب قبل النشر؟', 'الموافقة مطلوبة لشارة «موثّق». تجهيز مشوار أو إرسال مستندات لا يعني أن حسابك أصبح موثّقًا.']
    ].map(function (x) { return '<details class="fq mw-rise-target"><summary>' + x[0] + '</summary><p class="mu">' + x[1] + '</p></details>'; }).join('');
    panel(
      heroHTML('للكباتن', 'عربيتك فيها مكان؟',
        'خذ معك من يسير على طريقك. إن كنت متجهًا إلى العمل أو الجامعة، اعرض المقاعد الفاضية، وحدد نقاط الركوب وسعر المقعد، واستقبل طلبات من ركاب متجهين في الاتجاه نفسه.',
        ['عمولة ' + rate + '٪', 'أنت الذي يسعّر', 'لا يوجد ضمان دخل'], ''),
      '<span class="mwsec">لماذا يقود الكباتن معنا</span>' +
      '<div class="mwblock mw-rise-target"><b>أنت الذي يسعّر</b><span>تحدد سعر المقعد بنفسك، ويعرض التطبيق العمولة قبل النشر.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>طريقك وموعدك</b><span>اختر نقاط التجمع والمقاعد وأيام التكرار على طريقك أنت، دون تغيير مسارك.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>أنت تراجع الطلبات</b><span>ترى طلبات الركاب وتتفق معهم من المحادثة داخل التطبيق قبل الرحلة.</span></div>' +
      '<div class="mwblock mw-rise-target"><b>أمان ودعم</b><span>كود تأكيد للركوب، وتقييمات، وبلاغات خاصة للإدارة، وزر طوارئ 122 داخل التطبيق.</span></div>' +
      '<span class="mwsec">مثال حساب بسيط</span>' +
      '<div class="mwpay mw-rise-target">' +
      '<div class="r"><span>3 ركاب × 45 جنيه للمقعد</span><b>' + gross + ' جنيه</b></div>' +
      '<div class="r"><span>عمولة التطبيق ' + rate + '٪</span><b>− ' + fee + ' جنيه</b></div>' +
      '<div class="r net"><span>الصافي للمشوار</span><b>حوالي ' + net + ' جنيه</b></div>' +
      '</div>' +
      '<p class="mwnote">مثال توضيحي بأرقام افتراضية، وليس وعدًا بدخل. دخلك الفعلي يعتمد على الخط وعدد الركاب. السعر والمقاعد تحددها أنت، والراكب يدفع نقدًا وقت الركوب، والعمولة تُخصم من رصيدك.</p>' +
      '<span class="mwsec">من بياناتك إلى أول مشوار</span>' +
      '<div class="mwsteps">' +
      '<div class="mwstep mw-rise-target"><span class="n">1</span><span><b>احفظ حسابك وبيانات سيارتك</b><span class="t">بريد وكلمة سر، واسمك، وموديل السيارة ولونها ورقم اللوحة. تستطيع العودة إلى حسابك من أي جهاز.</span></span></div>' +
      '<div class="mwstep mw-rise-target"><span class="n">2</span><span><b>ارفع مستنداتك للمراجعة</b><span class="t">رخصة القيادة والبطاقة القومية، ورخصة السيارة اختيارية. صورك لك وللإدارة فقط، وشارة التوثيق لا تظهر إلا بعد الموافقة.</span></span></div>' +
      '<div class="mwstep mw-rise-target"><span class="n">3</span><span><b>جهّز طريقك واستقبل الطلبات</b><span class="t">حدد النقاط والموعد والمقاعد والسعر وأيام التكرار، وراجع طلبات الركاب واتفقوا من المحادثة داخل التطبيق.</span></span></div>' +
      '</div>' +
      '<span class="mwsec">أسئلة شائعة</span>' +
      faq +
      '<p class="mwnote">عمولة التطبيق الحالية ' + rate + '٪ من سعر كل راكب، وتُخصم من رصيد العمولة عند ركوب الراكب فعلًا. الرصيد ليس محفظة للسحب. الدفع الإلكتروني غير مفعّل بعد، فلا تدخل بيانات بطاقتك في التطبيق.</p>' +
      '<button class="btn mw-rise-target" onclick="mwCaptainStart()">جهّز أول مشوار</button>' +
      '<button class="btn g mw-rise-target" onclick="mwCaptainDocs()">ارفع مستنداتك للمراجعة</button>' +
      '<p class="mwnote">مشوار معايا ليس خدمة نجدة. أرقام الطوارئ في مصر تفتح شاشة الاتصال، ومشاركة الموقع لقطة وقت الإرسال وليست تتبعًا مباشرًا.</p>');
  }

  function captainStart() {
    if (typeof closeBk === 'function') closeBk();
    if (typeof driverPublish === 'function') driverPublish();
    else if (typeof tab === 'function') tab(2);
  }

  function captainDocs() {
    if (typeof closeBk === 'function') closeBk();
    if (typeof tab === 'function') tab(2);
    var e = document.getElementById('vfc');
    if (e) setTimeout(function () { try { e.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (x) { } }, 120);
  }

  /* ---------- entry points inside the app ---------- */
  function row(id, ic, title, sub, fn, extra) {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'card mwrow' + (extra || '');
    b.innerHTML = '<span class="mwric">' + icon(ic) + '</span><span class="mwr"><b>' + title + '</b><span class="mu">' + sub + '</span></span><span class="mwrar">' + CHEV + '</span>';
    b.onclick = fn;
    return b;
  }

  /* The areas browser is reachable from the search screen through the pickup
     picker, so the main screens keep exactly the same layout and taps as now. */
  function mountPicker(k) {
    if (+k !== 1) return;
    var l = document.getElementById('pkl');
    if (!l || document.getElementById('mw-pick-areas')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'mw-pick-areas';
    b.className = 'btn g';
    b.style.marginBottom = '8px';
    b.textContent = 'تصفح كل المناطق ونقاط التجمع · ' + AREAS_L.length + ' منطقة';
    b.onclick = areas;
    l.insertBefore(b, l.firstChild);
  }

  if (typeof pkl === 'function') {
    var origPkl = pkl;
    pkl = function (k) {
      var r = origPkl.apply(this, arguments);
      try { mountPicker(k); } catch (e) { }
      return r;
    };
  }

  function mountDrive() {
    var vfc = document.getElementById('vfc');
    if (!vfc || document.getElementById('mw-drive-card')) return;
    var b = row('mw-drive-card', 'car', 'للكباتن · كل ما تحتاج معرفته',
      'طريقة الحساب، والمستندات، والأسئلة الشائعة قبل أول مشوار', captain, ' mw-rise');
    /* The app hides the 3rd and 4th children of #v2 in the collapsed view, so this
       row goes in before #stat: the publish heading and form keep their positions. */
    var stat = document.getElementById('stat');
    if (stat) stat.insertAdjacentElement('beforebegin', b);
    else {
      var sec = document.getElementById('v2');
      if (sec) sec.appendChild(b); else vfc.insertAdjacentElement('afterend', b);
    }
  }

  function mountProf() {
    var e = document.getElementById('prof');
    if (!e || !e.children.length || e.querySelector('#mw-prof-card')) return;
    var card = document.createElement('div');
    card.id = 'mw-prof-card';
    card.className = 'card';
    card.innerHTML = '<div class="ct">' + icon('shield') + '<b>الأمان والكباتن</b></div>' +
      '<div class="mwlist plain">' +
      '<button type="button" onclick="mwSafety()"><span class="mwric">' + icon('shield') + '</span><span class="mwr"><b>الأمان في مشوار معايا</b><small>الميثاق، وما يحدث بعد البلاغ، وأرقام الطوارئ</small></span><span class="mwrar">' + CHEV + '</span></button>' +
      '<button type="button" onclick="mwCaptain()"><span class="mwric">' + icon('car') + '</span><span class="mwr"><b>القيادة مع مشوار معايا</b><small>طريقة الحساب، والمستندات، والأسئلة الشائعة</small></span><span class="mwrar">' + CHEV + '</span></button>' +
      '</div>';
    var out = e.querySelector('.sout');
    if (out && out.parentNode === e) e.insertBefore(card, out); else e.appendChild(card);
  }

  /* The account page is re-rendered by the app, so mount after each render. */
  if (typeof profR === 'function') {
    var origProfR = profR;
    profR = function () {
      var r = origProfR.apply(this, arguments);
      try { mountProf(); } catch (e) { }
      return r;
    };
  }

  window.mwAreas = areas;
  window.mwAreasFilter = areasFilter;
  window.mwAreasGov = areasGov;
  window.mwAreaOpen = areaOpen;
  window.mwPick = pick;
  window.mwSafety = safety;
  window.mwCaptain = captain;
  window.mwCaptainStart = captainStart;
  window.mwCaptainDocs = captainDocs;

  styles();
  function boot() {
    try { mountDrive(); mountProf(); } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  /* The app fills its own screens after sign-in; re-check until they are all there. */
  var tries = 0;
  var t = setInterval(function () {
    tries++;
    boot();
    if ((document.getElementById('mw-drive-card') && document.getElementById('mw-prof-card')) || tries > 40) clearInterval(t);
  }, 500);
})();
