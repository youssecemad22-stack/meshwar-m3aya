/* Web push opt-in and sync for Meshwar Maaya. Self-contained: reads the existing
   Supabase session from localStorage and talks to the REST API directly, so it
   never touches app.js internals. */
(() => {
  'use strict';
  const SUPA_URL = 'https://dbvzfcerkbhdolmocujm.supabase.co';
  const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRidnpmY2Vya2JoZG9sbW9jdWptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ2NDIxNjAsImV4cCI6MjExMDIxODE2MH0.Bb7HzibF8dd_aSh0V_rxtpT6Byw6lH-ERnPZ9nYQcWc';
  const VAPID_PUBLIC = 'BOzZSV2L7BwAdHrrcF8ZIidAg8sOELw8KyuPjPFa3z8NEnCgTADNXbCESd5ce_JlULzIY5ZrJ7so6XpNyDldKT4';
  const STORE_KEY = 'sb-dbvzfcerkbhdolmocujm-auth-token';
  const $ = id => document.getElementById(id);
  const isEn = () => document.documentElement.lang === 'en';
  const text = (ar, en) => isEn() ? en : ar;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
  /* Web push is only real in a standalone home-screen app on iOS, and it is absent from
     in-app browsers (WhatsApp, Instagram, Facebook, any WKWebView). In those places the
     Notification API is missing or reports "denied" before anyone was ever asked, so it is
     not a block the person can lift and must never be shown as one. */
  const webview = /(WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly)/i.test(navigator.userAgent)
    || (/iPhone|iPad|iPod/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent))
    || /; wv\)/.test(navigator.userAgent);
  const needsInstall = () => ios && !standalone();
  /* False when this context cannot do web push at all: the card then only explains how to get it. */
  const capable = () => supported && !needsInstall() && !webview;
  const permission = () => {
    try { return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'; } catch (_) { return 'unsupported'; }
  };

  function b64ToU8(base64) {
    const pad = '='.repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function session() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || !d.access_token || !d.user || !d.user.id) return null;
      if (d.expires_at && d.expires_at * 1000 < Date.now() + 30000) return null;
      return { token: d.access_token, uid: d.user.id };
    } catch (_) { return null; }
  }
  async function saveSub(sub) {
    const ses = session();
    if (!ses) return false;
    const keys = sub.toJSON();
    try {
      const r = await fetch(SUPA_URL + '/rest/v1/push_subscriptions?on_conflict=endpoint', {
        method: 'POST',
        headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + ses.token, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: ses.uid, endpoint: sub.endpoint, p256dh: keys.keys.p256dh, auth: keys.keys.auth, ua: navigator.userAgent.slice(0, 180), last_seen: new Date().toISOString() })
      });
      return r.ok;
    } catch (_) { return false; }
  }
  async function dropSub(endpoint) {
    const ses = session();
    if (!ses) return;
    try {
      await fetch(SUPA_URL + '/rest/v1/push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint), {
        method: 'DELETE',
        headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + ses.token }
      });
    } catch (_) {}
  }
  async function currentSub() {
    if (!supported) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription();
    } catch (_) { return null; }
  }
  async function enable() {
    const btn = $('push-enable');
    if (!capable()) { note(whereText()); return; }
    btn.disabled = true;
    try {
      let perm = permission();
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm !== 'granted') { note(text('لم يتم منح الإذن. يمكنك السماح بالإشعارات من إعدادات الموقع في المتصفح.', 'Permission was not granted. Allow notifications from the browser site settings.')); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUBLIC) });
      let ok = await saveSub(sub);
      if (!ok) { await new Promise(r => setTimeout(r, 2500)); ok = await saveSub(sub); }
      if (!ok) { note(text('تم تفعيل الإشعارات لكن تعذّر الحفظ على الخادم. يرجى المحاولة مرة أخرى مع اتصال بالإنترنت.', 'Notifications are on, but saving to the server failed. Try again while online.')); return; }
      try { await reg.showNotification('مشوار معايا', { body: text('تم تفعيل الإشعارات على هذا الجهاز', 'Notifications are on for this device 🎉'), icon: '/icon-192.png', tag: 'meshwar-push-welcome' }); } catch (_) {}
      render();
    } catch (_) {
      note(text('تعذّر التفعيل. يرجى المحاولة مرة أخرى.', 'Activation failed. Please try again.'));
    } finally { btn.disabled = false; }
  }
  async function disable() {
    const sub = await currentSub();
    if (sub) { try { await sub.unsubscribe(); } catch (_) {} await dropSub(sub.endpoint); }
    render();
  }
  function whereText() {
    return needsInstall()
      ? text('على الآيفون تعمل الإشعارات من التطبيق المثبّت على الشاشة الرئيسية: افتح التطبيق في Safari، اضغط زر المشاركة، اختر «إضافة إلى الشاشة الرئيسية»، ثم افتحه من الأيقونة.', 'On iPhone, notifications work from the app on your home screen: open the app in Safari, tap Share, choose "Add to Home Screen", then open it from the icon.')
      : text('الإشعارات تعمل من متصفح الموبايل (Chrome أو Safari) وليس من داخل تطبيق آخر. افتح الموقع في المتصفح لتفعيلها.', 'Notifications work from your phone browser (Chrome or Safari), not inside another app. Open the site in the browser to turn them on.');
  }
  function note(msg) {
    const copy = $('push-copy');
    if (copy) copy.textContent = msg;
  }
  async function renderCard() {
    const card = $('push-card');
    if (!card) return;
    const state = $('push-state'), copy = $('push-copy'), on = $('push-enable'), off = $('push-disable');
    if (needsInstall()) {
      state.textContent = text('يلزم التثبيت', 'Install first');
      copy.textContent = text('على الآيفون: ١) افتح التطبيق في Safari. ٢) اضغط زر المشاركة. ٣) اختر «إضافة إلى الشاشة الرئيسية». ٤) افتح التطبيق من الأيقونة ثم فعّل الإشعارات.', 'On iPhone: add the app to your home screen from the Safari share button, then open it from the icon and enable notifications here.');
      on.hidden = true; off.hidden = true;
      return;
    }
    if (webview) {
      state.textContent = text('من المتصفح', 'Use the browser');
      copy.textContent = whereText();
      on.hidden = true; off.hidden = true;
      return;
    }
    if (!supported) {
      state.textContent = text('غير مدعومة', 'Unsupported');
      copy.textContent = text('هذا المتصفح لا يدعم إشعارات الويب.', 'This browser does not support web push.');
      on.hidden = true; off.hidden = true;
      return;
    }
    if (permission() === 'denied') {
      state.textContent = text('محظورة', 'Blocked');
      copy.textContent = text('الإشعارات محظورة من المتصفح. يرجى السماح بها من إعدادات الموقع ثم العودة هنا.', 'Notifications are blocked by the browser. Allow them in site settings, then come back.');
      on.hidden = true; off.hidden = true;
      return;
    }
    const sub = await currentSub();
    if (permission() === 'granted' && sub) {
      state.textContent = text('مفعّلة ✓', 'On ✓');
      copy.textContent = text('ستصلك إشعارات الحجز والتحويلات والرسائل على هذا الجهاز حتى عند إغلاق التطبيق.', 'This device gets a notification when someone books with you or messages you, even when the app is closed.');
      on.hidden = true; off.hidden = false;
    } else {
      state.textContent = text('غير مفعّلة', 'Off');
      copy.textContent = text('فعّل الإشعارات لتصلك تنبيهات الحجز والتحويلات والرسائل حتى عند إغلاق التطبيق.', 'Turn them on to get a notification when someone books with you or replies in chat, even when the app is closed.');
      on.hidden = false; off.hidden = true;
    }
    on.textContent = text('فعّل الإشعارات', 'Enable notifications');
    off.textContent = text('إيقاف الإشعارات على هذا الجهاز', 'Disable notifications on this device');
  }
  async function render() {
    await renderCard();
    const ses = session();
    let h = $('push-home');
    if (!ses || !capable()) { if (h) h.remove(); return; }
    const host = $('nf');
    if (!host) return;
    if (!h) { h = document.createElement('div'); h.id = 'push-home'; host.parentNode.insertBefore(h, host); }
    const st = ($('push-state') || {}).textContent || '';
    const onNow = $('push-enable') && !$('push-enable').hidden;
    let html = '';
    const bell = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
    const card = (on, title, sub, btn, extra) => '<div class="nfp' + (extra ? ' col' : '') + '"><div class="nfr"><span class="nfi2">' + bell + '<i class="nfd ' + (on ? 'on' : 'off') + '"></i></span><div class="nft"><b>' + title + '</b><span>' + sub + '</span></div>' + (btn ? '<button class="btn nfb" id="push-home-btn" type="button">' + btn + '</button>' : '<span class="nfa" aria-hidden="true">\u2039</span>') + '</div>' + (extra ? '<div class="nfx">' + extra + '</div>' : '') + '</div>';
    if (st === 'مفعّلة ✓' || st === 'On ✓') {
      html = card(true, text('الإشعارات مفعّلة', 'Notifications are on'), text('ستصلك تنبيهات الحجز والتحويلات على هذا الجهاز · اضغط للعرض والإعدادات', 'Booking and transfer alerts reach this device · tap to view and manage'), '', '');
    } else if (onNow) {
      html = card(false, text('فعّل الإشعارات', 'Turn on notifications'), text('تنبيهات الحجز والتحويلات حتى عند إغلاق التطبيق', 'Alerts even when the app is closed'), text('تفعيل', 'Enable'), '');
    } else if (st === 'محظورة' || st === 'Blocked') {
      html = card(false, text('الإشعارات محظورة', 'Notifications are blocked'), text('يلزم السماح بها من إعدادات المتصفح', 'Allow them in browser settings'), '', (($('push-copy') || {}).textContent || ''));
    }
    if (h.dataset.h !== html) {
      h.dataset.h = html; h.innerHTML = html;
      const b = $('push-home-btn');
      if (b) b.addEventListener('click', async () => { b.disabled = true; await enable(); b.disabled = false; render(); });
      const nfp = h.querySelector('.nfp');
      if (nfp) {
        nfp.setAttribute('role', 'button');
        nfp.setAttribute('tabindex', '0');
        nfp.style.cursor = 'pointer';
        nfp.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('button')) return; notifSheet(); });
        nfp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); notifSheet(); } });
      }
    }
  }
  /* The home card opens this sheet: the notification list plus this device's push settings. */
  const STATE_KEY = 'carpool-live-v1';
  function stateNotifications() {
    try {
      const st = JSON.parse(localStorage.getItem(STATE_KEY) || '{}') || {};
      return Array.isArray(st.nt) ? st.nt : [];
    } catch (_) { return []; }
  }
  function whenText(at) {
    try { if (typeof window.ago === 'function') return window.ago(at); } catch (_) {}
    try { return new Date(at).toLocaleString(isEn() ? 'en' : 'ar-EG'); } catch (_) { return ''; }
  }
  async function pushState() {
    if (needsInstall()) return { state: 'install', label: text('يلزم التثبيت', 'Install first'), copy: text('على الآيفون: أضف التطبيق إلى الشاشة الرئيسية من Safari، ثم افتحه من الأيقونة وفعّل الإشعارات من هنا.', 'On iPhone, add the app to your home screen from Safari, open it from the icon, then enable notifications here.'), action: '', actionText: '', next: '' };
    if (webview) return { state: 'install', label: text('من المتصفح', 'Use the browser'), copy: whereText(), action: '', actionText: '', next: '' };
    if (!supported) return { state: 'unsupported', label: text('غير مدعومة', 'Unsupported'), copy: text('هذا المتصفح لا يدعم إشعارات الويب.', 'This browser does not support web push.'), action: '', actionText: '', next: '' };
    if (permission() === 'denied') return { state: 'blocked', label: text('محظورة', 'Blocked'), copy: text('الإشعارات محظورة من المتصفح. اسمح بها من إعدادات الموقع ثم عُد إلى هنا.', 'Notifications are blocked by the browser. Allow them in site settings, then come back.'), action: '', actionText: '', next: '' };
    const sub = await currentSub();
    if (permission() === 'granted' && sub) return { state: 'on', label: text('مفعّلة', 'On'), copy: text('ستصلك تنبيهات الحجز والتحويلات والرسائل على هذا الجهاز حتى عند إغلاق التطبيق.', 'This device gets booking, transfer and message alerts, even when the app is closed.'), action: 'off', actionText: text('إيقاف الإشعارات على هذا الجهاز', 'Turn off notifications on this device'), next: 'off' };
    return { state: 'off', label: text('غير مفعّلة', 'Off'), copy: text('فعّل الإشعارات لتصلك تنبيهات الحجز والتحويلات والرسائل حتى عند إغلاق التطبيق.', 'Turn them on to get booking, transfer and message alerts, even when the app is closed.'), action: 'on', actionText: text('تفعيل الإشعارات', 'Turn on notifications'), next: 'on' };
  }
  async function drawSettings(slot) {
    if (!slot) return;
    const s = await pushState();
    slot.innerHTML = '';
    slot.style.cssText = 'margin-top:12px;padding-top:12px;border-top:1px dashed var(--bd);display:flex;flex-direction:column;gap:8px';
    const head = document.createElement('div');
    head.className = 'row';
    const t = document.createElement('b');
    t.style.fontSize = '14px';
    t.textContent = text('إشعارات هذا الجهاز', 'Notifications on this device');
    const chip = document.createElement('span');
    chip.textContent = s.label;
    const tone = s.state === 'on' ? 'var(--ac)' : s.state === 'off' ? '#B45309' : s.state === 'blocked' ? 'var(--er)' : 'var(--mu)';
    chip.style.cssText = 'flex:none;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--soft);color:' + tone;
    head.appendChild(t); head.appendChild(chip); slot.appendChild(head);
    const p = document.createElement('p');
    p.className = 'mu';
    p.style.margin = '0';
    p.textContent = s.copy;
    slot.appendChild(p);
    if (!s.action) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn' + (s.action === 'off' ? ' g' : '');
    btn.style.minHeight = '44px';
    btn.textContent = s.actionText;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      if (s.action === 'off') await disable(); else await enable();
      const said = (($('push-copy') || {}).textContent || '');
      await render();
      await drawSettings(slot);
      const after = await pushState();
      if (after.state !== s.next && said && said !== after.copy) {
        const n = document.createElement('p');
        n.className = 'mu';
        n.style.margin = '0';
        n.textContent = said;
        slot.appendChild(n);
      }
    });
    slot.appendChild(btn);
  }
  function notifSheet() {
    const bk = $('bk');
    if (!bk) return;
    let card = null;
    if (typeof window.nsh === 'function') { try { window.nsh(); card = bk.querySelector('.card'); } catch (_) { card = null; } }
    if (!card) {
      const nt = stateNotifications();
      bk.innerHTML = '';
      card = document.createElement('div');
      card.className = 'card';
      const head = document.createElement('div');
      head.className = 'row';
      const b = document.createElement('b');
      b.textContent = text('الإشعارات', 'Notifications');
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn g';
      close.style.minHeight = '36px';
      close.textContent = text('إغلاق', 'Close');
      close.addEventListener('click', () => { bk.innerHTML = ''; });
      head.appendChild(b); head.appendChild(close); card.appendChild(head);
      if (nt.length) {
        nt.slice(0, 30).forEach(x => {
          const row = document.createElement('div');
          row.className = 'tl';
          const body = document.createElement('div');
          body.textContent = String(x && x.t != null ? x.t : '');
          const when = document.createElement('div');
          when.className = 'mu';
          when.textContent = whenText(x && x.at);
          body.appendChild(when);
          row.appendChild(document.createElement('i'));
          row.appendChild(body);
          card.appendChild(row);
        });
      } else {
        const empty = document.createElement('span');
        empty.className = 'mu';
        empty.textContent = text('لا توجد إشعارات بعد.', 'No notifications yet.');
        card.appendChild(empty);
      }
      bk.appendChild(card);
    }
    let slot = card.querySelector('#mwn-push-set');
    if (!slot) { slot = document.createElement('div'); slot.id = 'mwn-push-set'; card.appendChild(slot); }
    drawSettings(slot);
  }

  function buildCard() {
    if ($('push-card')) return;
    const profile = $('v5');
    if (!profile) return;
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'push-card';
    card.innerHTML = '<div class="row"><h2 id="push-title" style="margin:0"></h2><span class="chip" id="push-state"></span></div><p class="mu" id="push-copy"></p><button class="btn" id="push-enable" type="button"></button><button class="btn g" id="push-disable" type="button" hidden></button>';
    profile.appendChild(card);
    $('push-title').textContent = text('إشعارات الهاتف', 'Phone notifications');
    $('push-enable').addEventListener('click', enable);
    $('push-disable').addEventListener('click', disable);
    render();
  }
  async function resync() {
    if (!capable() || permission() !== 'granted') return;
    const sub = await currentSub();
    if (sub) await saveSub(sub);
  }
  function toastInline(title, body) {
    let t = $('toast');
    if (!t) return;
    t.textContent = (title ? title + ' · ' : '') + (body || '');
    t.style.display = 'block';
    clearTimeout(toastInline.i);
    toastInline.i = setTimeout(() => { t.style.display = 'none'; }, 4000);
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'push-received') toastInline(event.data.title, event.data.body);
    });
  }
  new MutationObserver(() => { buildCard(); render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.addEventListener('load', () => {
    buildCard();
    setTimeout(resync, 2000);
    setTimeout(resync, 8000);
    setTimeout(resync, 20000);
  });
  setInterval(() => { if (!document.hidden) render(); }, 5000);
  if (document.readyState !== 'loading') buildCard(); else document.addEventListener('DOMContentLoaded', buildCard);
})();
