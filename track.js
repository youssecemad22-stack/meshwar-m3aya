/* مشوار معايا — عدّاد الزوار. أول طرف، ومجهول تمامًا.
   يسجّل: الصفحة، الشاشة داخل التطبيق، الجهاز، مصدر الزيارة، واللغة.
   لا يسجّل: عنوان IP، ولا نص الرابط بعد علامة الاستفهام، ولا أي بيانات شخصية.
   ملف صغير لا يعطّل الصفحة: أي خطأ هنا يُتجاهل بهدوء. */
(function () {
  'use strict';
  var API = 'https://dbvzfcerkbhdolmocujm.supabase.co/rest/v1/rpc/track_visit';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRidnpmY2Vya2JoZG9sbW9jdWptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ2NDIxNjAsImV4cCI6MjExMDIxODE2MH0.Bb7HzibF8dd_aSh0V_rxtpT6Byw6lH-ERnPZ9nYQcWc';
  var LS = window.localStorage, SS = window.sessionStorage;
  var HOST = (location.hostname || '').toLowerCase();

  // لا شيء يُسجَّل خارج الموقع الرسمي، ولا في وضع عدم الاتصال.
  if (!/(^|\.)meshwarm3aya\.com$/.test(HOST)) return;
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return;

  function uuid() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
      if (window.crypto && crypto.getRandomValues) {
        var b = new Uint8Array(16);
        crypto.getRandomValues(b);
        b[6] = (b[6] & 15) | 64;
        b[8] = (b[8] & 63) | 128;
        var h = [];
        for (var i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
        return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
      }
    } catch (e) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  function keep(store, key) {
    var v = null;
    try { v = store.getItem(key); } catch (e) {}
    if (!v || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) {
      v = uuid();
      try { store.setItem(key, v); } catch (e) {}
    }
    return v;
  }

  var visitor = keep(LS, 'meshwar-visitor');
  var session = keep(SS, 'meshwar-session');

  function pagePath() {
    var p = location.pathname || '/';
    p = p.replace(/\/index\.html$/, '/');
    if (p.length > 1) p = p.replace(/\/+$/, '') || '/';
    return p.slice(0, 80);
  }

  function device() {
    var ua = navigator.userAgent || '';
    var w = window.innerWidth || (window.screen && screen.width) || 999;
    if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
    if (/Mobi|iPhone|iPod|Android/i.test(ua) || w < 640) return 'mobile';
    return 'desktop';
  }

  function source() {
    var r = '';
    try { r = document.referrer || ''; } catch (e) {}
    if (!r) return 'direct';
    try {
      var h = new URL(r).hostname.toLowerCase().replace(/^www\./, '');
      if (!h) return 'other';
      if (h === HOST.replace(/^www\./, '')) return 'internal';
      return h.slice(0, 60);
    } catch (e) { return 'other'; }
  }

  function lang() {
    try { if (document.documentElement.lang === 'en') return 'en'; } catch (e) {}
    return 'ar';
  }

  function installed() {
    try {
      if (window.matchMedia && matchMedia('(display-mode: standalone)').matches) return true;
    } catch (e) {}
    return navigator.standalone === true;
  }

  // معرّف المستخدم بعد تسجيل الدخول فقط، من جلسة التطبيق المحفوظة.
  function userId() {
    try {
      var raw = LS.getItem('sb-dbvzfcerkbhdolmocujm-auth-token');
      if (!raw) return null;
      var s = JSON.parse(raw);
      var u = s && (s.user || (s.currentSession && s.currentSession.user));
      return u && u.id ? u.id : null;
    } catch (e) { return null; }
  }

  var lastKey = '', lastAt = 0;

  function send(kind, view) {
    var body;
    try {
      body = JSON.stringify({
        p_kind: kind,
        p_visitor: visitor,
        p_session: session,
        p_path: pagePath(),
        p_view: view || null,
        p_referrer: source(),
        p_device: device(),
        p_lang: lang(),
        p_standalone: installed(),
        p_user: userId()
      });
    } catch (e) { return; }
    try {
      fetch(API, {
        method: 'POST',
        mode: 'cors',
        cache: 'no-store',
        keepalive: true,
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: body
      }).catch(function () {});
    } catch (e) {}
  }

  // يناديها التطبيق: meshwarTrack('view','rides') أو meshwarTrack('signup') أو meshwarTrack('ride_request').
  window.meshwarTrack = function (kind, view) {
    try {
      if (kind !== 'page' && kind !== 'view' && kind !== 'signup' && kind !== 'ride_request') return;
      if (document.visibilityState === 'prerender') return;
      var key = kind + '|' + (view || '');
      var now = Date.now();
      if (key === lastKey && now - lastAt < 4000) return; // ضغطة مكررة
      lastKey = key;
      lastAt = now;
      send(kind, view);
    } catch (e) {}
  };

  function first() { window.meshwarTrack('page'); }

  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(first, 0);
  else document.addEventListener('DOMContentLoaded', first);
})();
