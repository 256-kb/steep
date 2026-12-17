/* src/account.js — Comptes (pseudo + mot de passe), sauvegarde de la progression sur le Worker Cloudflare, multi-comptes */
const AlpineAccount = (() => {
  const KEY = 'vertige.acct.v1';
  const SHOP_KEY = 'poudreuse.save.v1';
  const SOCIAL_KEY = 'vertige.social.v1';
  const TS_KEY = 'vertige.acct.ts';
  const RELOAD_KEY = 'vertige.acct.rl';

  function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; }
  }

  function loadState() {
    const d = readJSON(KEY);
    const st = { cur: '', accounts: {} };
    if (d && typeof d === 'object') {
      if (d.accounts && typeof d.accounts === 'object') {
        for (const [k, v] of Object.entries(d.accounts)) {
          if (v && typeof v.name === 'string' && typeof v.token === 'string') st.accounts[k] = { name: v.name, token: v.token };
        }
      }
      if (typeof d.cur === 'string' && st.accounts[d.cur]) st.cur = d.cur;
    }
    return st;
  }

  let state = loadState();
  let pushTimer = 0;
  let busy = false;

  function persistState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }

  function httpBase() {
    const base = typeof AlpineNet !== 'undefined' && AlpineNet.getRelayUrl ? AlpineNet.getRelayUrl() : '';
    if (!base) return '';
    let b = base;
    if (b.startsWith('wss://')) b = 'https://' + b.slice(6);
    else if (b.startsWith('ws://')) b = 'http://' + b.slice(5);
    // Les tests locaux headless ne doivent jamais toucher la prod
    if (typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && /workers\.dev/i.test(b)) return '';
    return b;
  }

  async function api(body, keepalive = false) {
    const base = httpBase();
    if (!base) return { ok: false, error: 'offline' };
    try {
      const r = await fetch(base + '/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(body),
        keepalive: !!keepalive
      });
      const j = await r.json();
      return j && typeof j === 'object' ? j : { ok: false, error: 'network' };
    } catch (_) {
      return { ok: false, error: 'network' };
    }
  }

  function localTs() { return Number(localStorage.getItem(TS_KEY)) || 0; }

  function snapshot() {
    const social = readJSON(SOCIAL_KEY) || {};
    return {
      shop: readJSON(SHOP_KEY),
      friends: Array.isArray(social.friends) ? social.friends.slice(0, 50) : []
    };
  }

  function currentToken() {
    return state.cur && state.accounts[state.cur] ? state.accounts[state.cur].token : '';
  }

  function touch() {
    try { localStorage.setItem(TS_KEY, String(Date.now())); } catch (_) {}
    if (!state.cur) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { push(false); }, 3500);
  }

  async function push(keepalive) {
    clearTimeout(pushTimer);
    pushTimer = 0;
    const token = currentToken();
    if (!token) return false;
    const res = await api({ action: 'save', token, save: snapshot(), ts: localTs() || Date.now() }, keepalive);
    return !!(res && res.ok);
  }

  function applyData(res) {
    const save = res.save || {};
    if (save.shop && typeof save.shop === 'object') localStorage.setItem(SHOP_KEY, JSON.stringify(save.shop));
    else localStorage.removeItem(SHOP_KEY);
    const old = readJSON(SOCIAL_KEY) || {};
    const same = old.uid === res.uid;
    const social = {
      uid: res.uid,
      name: res.name,
      friends: Array.isArray(save.friends) ? save.friends : [],
      requests: same && Array.isArray(old.requests) ? old.requests : [],
      dms: same && old.dms && typeof old.dms === 'object' ? old.dms : {},
      unread: same && old.unread && typeof old.unread === 'object' ? old.unread : {}
    };
    localStorage.setItem(SOCIAL_KEY, JSON.stringify(social));
    localStorage.setItem('poudreuse.name', res.name);
    localStorage.setItem(TS_KEY, String(res.ts || 0));
  }

  function reload() {
    try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (_) {}
    setTimeout(() => location.reload(), 60);
  }

  async function check(name) {
    const r = await api({ action: 'check', name });
    return r;
  }

  async function register(name, pass) {
    if (busy) return { ok: false, error: 'busy' };
    busy = true;
    try {
      const social = readJSON(SOCIAL_KEY) || {};
      const prevCur = state.cur;
      if (prevCur) await push(false);
      const res = await api({ action: 'register', name, pass, uid: social.uid, save: snapshot(), ts: Date.now() });
      if (!res.ok) return res;
      const key = res.name.toLowerCase();
      state.accounts[key] = { name: res.name, token: res.token };
      state.cur = key;
      persistState();
      // La progression locale vient d'être importée : on garde les données actuelles et on adopte le pseudo du compte
      applyData({ ...res, save: res.save || snapshot() });
      reload();
      return res;
    } finally {
      busy = false;
    }
  }

  async function login(name, pass) {
    if (busy) return { ok: false, error: 'busy' };
    busy = true;
    try {
      if (state.cur) await push(false);
      const res = await api({ action: 'login', name, pass });
      if (!res.ok) return res;
      const key = res.name.toLowerCase();
      state.accounts[key] = { name: res.name, token: res.token };
      state.cur = key;
      persistState();
      applyData(res);
      reload();
      return res;
    } finally {
      busy = false;
    }
  }

  async function switchTo(name) {
    if (busy) return { ok: false, error: 'busy' };
    const key = String(name || '').toLowerCase();
    const acc = state.accounts[key];
    if (!acc || key === state.cur) return { ok: false, error: 'bad_session' };
    busy = true;
    try {
      if (state.cur) await push(false);
      const res = await api({ action: 'session', token: acc.token });
      if (!res.ok) {
        if (res.error === 'bad_session') { delete state.accounts[key]; persistState(); }
        return res;
      }
      state.cur = key;
      persistState();
      applyData(res);
      reload();
      return res;
    } finally {
      busy = false;
    }
  }

  async function logout() {
    if (busy || !state.cur) return { ok: false };
    busy = true;
    try {
      await push(false);
      state.cur = '';
      persistState();
      // Retour en invité : appareil remis à zéro (nouveau code ami)
      try {
        localStorage.removeItem(SHOP_KEY);
        localStorage.removeItem(SOCIAL_KEY);
        localStorage.removeItem('poudreuse.name');
        localStorage.removeItem(TS_KEY);
      } catch (_) {}
      reload();
      return { ok: true };
    } finally {
      busy = false;
    }
  }

  function forget(name) {
    const key = String(name || '').toLowerCase();
    if (key === state.cur) return false;
    delete state.accounts[key];
    persistState();
    return true;
  }

  // Au démarrage : récupère la progression serveur si elle est plus récente, sinon pousse la locale
  async function init() {
    const token = currentToken();
    if (!token) return;
    const res = await api({ action: 'session', token });
    if (!res.ok) {
      if (res.error === 'bad_session') { state.cur = ''; persistState(); }
      return;
    }
    const lts = localTs();
    if ((res.ts || 0) > lts) {
      let recent = 0;
      try { recent = Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch (_) {}
      if (Date.now() - recent < 15000) return;
      applyData(res);
      reload();
    } else if (lts > (res.ts || 0)) {
      push(false);
    }
  }

  try {
    window.addEventListener('pagehide', () => { if (currentToken() && pushTimer) push(true); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && currentToken() && pushTimer) push(true); });
  } catch (_) {}

  async function adminCall(key, body) {
    const base = httpBase();
    if (!base) return { ok: false, error: 'offline' };
    try {
      const r = await fetch(base + '/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ key, ...(body || {}) })
      });
      const j = await r.json();
      return j && typeof j === 'object' ? j : { ok: false, error: 'network' };
    } catch (_) {
      return { ok: false, error: 'network' };
    }
  }

  function impersonate(res) {
    if (!res || !res.ok || !res.token || !res.name) return false;
    const lower = String(res.name).toLowerCase();
    state.accounts[lower] = { name: res.name, token: res.token };
    state.cur = lower;
    persistState();
    applyData(res);
    reload();
    return true;
  }

  return {
    init,
    touch,
    check,
    register,
    login,
    switchTo,
    logout,
    forget,
    adminCall,
    impersonate,
    current: () => (state.cur && state.accounts[state.cur] ? state.accounts[state.cur].name : ''),
    list: () => Object.values(state.accounts).map((a) => a.name),
    isBusy: () => busy
  };
})();
