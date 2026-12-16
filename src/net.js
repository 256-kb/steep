/* src/net.js — Multijoueur temps réel via relais WebSocket (Cloudflare Workers + Durable Objects).
   Une « session » = un code (ex: 5 caractères). Le navigateur se connecte en wss:// (port 443)
   à l'instance de Durable Object correspondant au code saisi, sans aucun P2P/WebRTC. */
const AlpineNet = (() => {
  // URL du relais Cloudflare Worker (remplacer après `npx wrangler deploy` dans worker/)
  const DEFAULT_RELAY_URL = 'wss://steep.nino-chevalier.workers.dev';
  const RELAY_STORAGE_KEY = 'poudreuse.ws';

  const supported = typeof WebSocket !== 'undefined';

  let S = null;

  function normalizeRelayUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || s.includes('YOUR-SUBDOMAIN') || s.includes('<')) return '';
    if (/^https:\/\//i.test(s)) s = 'wss://' + s.slice(8);
    else if (/^http:\/\//i.test(s)) s = 'ws://' + s.slice(7);
    if (!/^wss?:\/\//i.test(s)) return '';
    try {
      const u = new URL(s);
      if (u.protocol !== 'wss:' && u.protocol !== 'ws:') return '';
      let pathname = u.pathname.replace(/\/(?:room|ws)\/[^/]*\/?$/i, '').replace(/\/+$/, '');
      if (pathname === '/') pathname = '';
      return `${u.protocol}//${u.host}${pathname}`;
    } catch (_) {
      return '';
    }
  }

  function getRelayUrl() {
    try {
      const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ws') : '';
      if (qs) {
        const low = qs.trim().toLowerCase();
        if (low === 'reset' || low === 'clear') {
          try { localStorage.removeItem(RELAY_STORAGE_KEY); } catch (_) {}
        } else {
          const clean = normalizeRelayUrl(qs);
          if (clean) {
            try { localStorage.setItem(RELAY_STORAGE_KEY, clean); } catch (_) {}
            return clean;
          }
        }
      }
    } catch (_) {}

    if (typeof window !== 'undefined' && window.POUDREUSE_WS_URL) {
      const clean = normalizeRelayUrl(window.POUDREUSE_WS_URL);
      if (clean) return clean;
    }

    try {
      const saved = localStorage.getItem(RELAY_STORAGE_KEY);
      const clean = normalizeRelayUrl(saved);
      if (clean) return clean;
    } catch (_) {}

    return normalizeRelayUrl(DEFAULT_RELAY_URL);
  }

  function isConfigured() {
    return Boolean(getRelayUrl());
  }

  function normCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function cleanName(n) {
    return String(n || '').replace(/[<>&"'`]/g, '').trim().slice(0, 14) || 'Skieur';
  }

  function generateCode() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const a = crypto.getRandomValues(new Uint8Array(5));
      for (let i = 0; i < 5; i++) s += c[a[i] % c.length];
    } else {
      for (let i = 0; i < 5; i++) s += c[Math.floor(Math.random() * c.length)];
    }
    return s;
  }

  function emitStatus(override) {
    if (!S || !S.opts || !S.opts.onStatus) return;
    if (override) {
      S.opts.onStatus(override);
      return;
    }
    const names = [];
    for (const p of S.peers.values()) names.push(p.name || 'Skieur');
    S.opts.onStatus({
      connected: S.connected,
      trackers: S.connected ? 1 : 0,
      peers: S.peers.size,
      names,
      error: S.error
    });
  }

  function connectSession(s) {
    if (S !== s || s.closed) return;
    clearTimeout(s.retryTimer);
    s.retryTimer = 0;

    if (s.ws) {
      try {
        s.ws.onopen = null;
        s.ws.onmessage = null;
        s.ws.onclose = null;
        s.ws.onerror = null;
        s.ws.close();
      } catch (_) {}
      s.ws = null;
    }

    const endpoint = `${s.relayUrl}/room/${encodeURIComponent(s.code)}`;
    let ws;
    try {
      ws = new WebSocket(endpoint);
    } catch (_) {
      s.connected = false;
      s.error = 'reconnecting';
      emitStatus();
      const delay = s.retryMs;
      s.retryMs = Math.min(8000, s.retryMs * 2);
      s.retryTimer = setTimeout(() => connectSession(s), delay);
      return;
    }

    s.ws = ws;

    ws.onopen = () => {
      if (S !== s || s.closed || s.ws !== ws) {
        try { ws.close(); } catch (_) {}
        return;
      }
      s.connected = true;
      s.retryMs = 1000;
      s.error = '';
      const meta = s.opts.getMeta ? s.opts.getMeta() : {};
      try {
        ws.send(JSON.stringify({ t: 'h', name: s.name, meta }));
      } catch (_) {}
      clearInterval(s.pingTimer);
      s.pingTimer = setInterval(() => {
        if (S === s && !s.closed && s.ws === ws && ws.readyState === 1) {
          try { ws.send('{"t":"ping"}'); } catch (_) {}
        }
      }, 25000);
      emitStatus();
    };

    ws.onmessage = (ev) => {
      if (S !== s || s.closed || s.ws !== ws) return;
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (!m || typeof m !== 'object') return;

      if (m.t === 'welcome') {
        s.myId = String(m.id || '');
        if (Array.isArray(m.peers)) {
          for (const p of m.peers) {
            if (!p || !p.id || p.id === s.myId) continue;
            const pid = String(p.id);
            const info = { id: pid, name: cleanName(p.name), meta: p.meta || {} };
            s.peers.set(pid, info);
            if (s.opts.onHello) s.opts.onHello(pid, info);
          }
        }
        emitStatus();
      } else if (m.t === 'h') {
        if (!m.id || m.id === s.myId) return;
        const pid = String(m.id);
        const info = { id: pid, name: cleanName(m.name), meta: m.meta || {} };
        s.peers.set(pid, info);
        if (s.opts.onHello) s.opts.onHello(pid, info);
        emitStatus();
      } else if (m.t === 's') {
        if (!m.id || m.id === s.myId || !Array.isArray(m.d)) return;
        if (s.opts.onState) s.opts.onState(String(m.id), m.d);
      } else if (m.t === 'chat') {
        if (!m.id || m.id === s.myId || typeof m.txt !== 'string') return;
        const txt = m.txt.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
        if (txt && s.opts.onChat) s.opts.onChat(String(m.id), cleanName(m.name), txt);
      } else if (m.t === 'v') {
        if (!m.id || m.id === s.myId || typeof m.a !== 'string' || !m.a) return;
        if (s.opts.onVoice) s.opts.onVoice(String(m.id), Number(m.r) || 12000, m.a);
      } else if (m.t === 'bye') {
        if (!m.id) return;
        const pid = String(m.id);
        if (s.peers.delete(pid)) {
          if (s.opts.onLeave) s.opts.onLeave(pid);
          emitStatus();
        }
      } else if (m.t === 'err') {
        s.error = String(m.reason || 'error');
        if (m.reason === 'room_full') s.closed = true;
        emitStatus();
      }
    };

    ws.onclose = (ev) => {
      if (S !== s || s.ws !== ws) return;
      clearInterval(s.pingTimer);
      s.pingTimer = 0;
      s.connected = false;
      s.ws = null;

      if (s.peers.size > 0) {
        const dropped = [...s.peers.keys()];
        s.peers.clear();
        if (s.opts.onLeave) {
          for (const id of dropped) s.opts.onLeave(id);
        }
      }

      if (ev && ev.code === 4001) {
        s.error = 'room_full';
        s.closed = true;
      } else if (!s.closed) {
        s.error = 'reconnecting';
        const delay = s.retryMs;
        s.retryMs = Math.min(8000, s.retryMs * 2);
        s.retryTimer = setTimeout(() => connectSession(s), delay);
      }
      emitStatus();
    };

    ws.onerror = () => {
      try { ws.close(); } catch (_) {}
    };
  }

  async function join(code, opts = {}) {
    leave();
    code = normCode(code);
    if (!supported || code.length < 3) return false;

    const relayUrl = getRelayUrl();
    if (!relayUrl) {
      if (opts.onStatus) {
        opts.onStatus({ connected: false, trackers: 0, peers: 0, names: [], error: 'unconfigured' });
      }
      return false;
    }

    const s = {
      code,
      opts,
      name: cleanName(opts.name),
      myId: '',
      relayUrl,
      ws: null,
      peers: new Map(),
      connected: false,
      closed: false,
      error: '',
      retryMs: 1000,
      retryTimer: 0,
      pingTimer: 0
    };
    S = s;

    emitStatus();
    connectSession(s);
    return true;
  }

  function leave() {
    if (!S) return;
    const s = S;
    S = null;
    s.closed = true;
    clearTimeout(s.retryTimer);
    clearInterval(s.pingTimer);
    if (s.ws) {
      try {
        if (s.ws.readyState === 1) s.ws.send('{"t":"bye"}');
      } catch (_) {}
      try {
        s.ws.onopen = null;
        s.ws.onmessage = null;
        s.ws.onclose = null;
        s.ws.onerror = null;
        s.ws.close(1000, 'leave');
      } catch (_) {}
    }
    s.peers.clear();
  }

  function sendState(arr) {
    if (!S || !S.ws || S.ws.readyState !== 1 || S.ws.bufferedAmount >= 65536) return;
    try {
      S.ws.send(JSON.stringify({ t: 's', d: arr }));
    } catch (_) {}
  }

  function sendMeta() {
    if (!S || !S.ws || S.ws.readyState !== 1) return;
    const meta = S.opts.getMeta ? S.opts.getMeta() : {};
    try {
      S.ws.send(JSON.stringify({ t: 'h', name: S.name, meta }));
    } catch (_) {}
  }

  function sendChat(raw) {
    const txt = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
    if (!txt || !S || !S.ws || S.ws.readyState !== 1) return '';
    try {
      S.ws.send(JSON.stringify({ t: 'chat', txt }));
      return txt;
    } catch (_) {
      return '';
    }
  }

  function sendVoice(sampleRate, b64) {
    if (!S || !S.ws || S.ws.readyState !== 1 || S.ws.bufferedAmount >= 65536) return;
    if (typeof b64 !== 'string' || !b64) return;
    try {
      S.ws.send(JSON.stringify({ t: 'v', r: sampleRate || 12000, a: b64 }));
    } catch (_) {}
  }

  return {
    supported,
    join,
    leave,
    sendState,
    sendMeta,
    sendChat,
    sendVoice,
    generateCode,
    normCode,
    cleanName,
    getRelayUrl,
    isConfigured,
    isActive: () => !!S,
    myId: () => (S ? S.myId : ''),
    code: () => (S ? S.code : '')
  };
})();
