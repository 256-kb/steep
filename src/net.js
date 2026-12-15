/* src/net.js — Multijoueur P2P (WebRTC DataChannel), sans serveur à nous.
   Une « session » = un code. Le code est haché (SHA-1) et sert de « torrent » : les joueurs se trouvent via
   des trackers WebTorrent publics (simple échange d'offres/réponses WebRTC), puis tout passe en direct entre navigateurs. */
const AlpineNet = (() => {
  const TRACKERS = [
    'wss://tracker.openwebtorrent.com',
    'wss://tracker.webtorrent.dev',
    'wss://tracker.btorrent.xyz',
    'wss://tracker.files.fm:7073/announce'
  ];
  const RTC_CFG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ]
  };
  const MAX_PEERS = 7;
  const supported = typeof RTCPeerConnection !== 'undefined' && typeof WebSocket !== 'undefined' &&
    typeof crypto !== 'undefined' && !!crypto.subtle;

  let S = null;

  function randId(n) {
    const c = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const a = crypto.getRandomValues(new Uint8Array(n));
    let s = '';
    for (let i = 0; i < n; i++) s += c[a[i] % 36];
    return s;
  }

  async function hashRoom(code) {
    const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode('poudreuse-ski-v1:' + code));
    let s = '';
    const u = new Uint8Array(d);
    for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return s;
  }

  function normCode(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function cleanName(n) {
    return String(n || '').replace(/[<>&"'`]/g, '').trim().slice(0, 14) || 'Skieur';
  }

  function iceDone(pc, ms) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve();
      const t = setTimeout(done, ms);
      function done() { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', chk); resolve(); }
      function chk() { if (pc.iceGatheringState === 'complete') done(); }
      pc.addEventListener('icegatheringstatechange', chk);
    });
  }

  function emitStatus() {
    if (!S || !S.opts.onStatus) return;
    let open = 0;
    for (const w of S.sockets.values()) if (w.readyState === 1) open++;
    const names = [];
    const seen = new Set();
    for (const p of S.peers.values()) {
      if (p.open) { seen.add(p.id); names.push((p.info && p.info.name) || 'Skieur'); }
    }
    if (S.bcPeers) {
      for (const [id, info] of S.bcPeers) {
        if (!seen.has(id)) { seen.add(id); names.push(info.name || 'Skieur'); }
      }
    }
    S.opts.onStatus({ trackers: open, peers: seen.size, names });
  }

  // ----- Peers -----
  function attach(pc, dc, remoteId, role) {
    const conn = { pc, dc, id: remoteId, role, open: false, info: null };
    const tag = remoteId + '/' + role;

    function drop() {
      if (conn.dropped) return;
      conn.dropped = true;
      try { dc.close(); } catch (_) {}
      try { pc.close(); } catch (_) {}
      if (S && S.peers.get(remoteId) === conn) {
        S.peers.delete(remoteId);
        if (conn.open && S.opts.onLeave) S.opts.onLeave(remoteId);
      }
      conn.open = false;
      emitStatus();
    }
    conn.drop = drop;

    dc.onopen = () => {
      if (!S) return;
      const existing = S.peers.get(remoteId);
      if (existing && existing !== conn && existing.open) {
        // Doublon (connexions simultanées) : on garde celle initiée par l'id le plus petit
        const initOf = (c) => (c.role === 'offerer' ? S.myId : remoteId);
        if (initOf(conn) < initOf(existing)) {
          S.peers.delete(remoteId);
          existing.open = false;
          existing.dropped = true;
          try { existing.dc.close(); existing.pc.close(); } catch (_) {}
        } else {
          conn.dropped = true;
          try { dc.close(); pc.close(); } catch (_) {}
          return;
        }
      }
      conn.open = true;
      S.peers.set(remoteId, conn);
      try { dc.send(JSON.stringify({ t: 'h', id: S.myId, name: S.name, meta: S.opts.getMeta ? S.opts.getMeta() : {} })); } catch (_) {}
      emitStatus();
    };
    dc.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (!S || !m) return;
      if (m.t === 'h') {
        conn.info = { id: remoteId, name: cleanName(m.name), meta: m.meta || {} };
        if (S.opts.onHello) S.opts.onHello(remoteId, conn.info);
        emitStatus();
      } else if (m.t === 's' && Array.isArray(m.d)) {
        if (S.opts.onState) S.opts.onState(remoteId, m.d);
      }
    };
    dc.onclose = drop;
    dc.onerror = drop;
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        setTimeout(() => { if (pc.connectionState !== 'connected') drop(); }, pc.connectionState === 'disconnected' ? 4000 : 0);
      }
    };
    conn._tag = tag;
    return conn;
  }

  async function makeOffer() {
    const pc = new RTCPeerConnection(RTC_CFG);
    const dc = pc.createDataChannel('poudreuse');
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await iceDone(pc, 900);
    const id = randId(20);
    S.pending.set(id, { pc, dc, ts: Date.now() });
    return { offer_id: id, offer: { type: 'offer', sdp: pc.localDescription.sdp } };
  }

  function sendAll(msg) {
    const txt = JSON.stringify(msg);
    for (const ws of S.sockets.values()) if (ws.readyState === 1) { try { ws.send(txt); } catch (_) {} }
  }

  async function announceCycle(first) {
    if (!S) return;
    const now = Date.now();
    for (const [id, p] of S.pending) {
      if (now - p.ts > 30000) { try { p.pc.close(); } catch (_) {} S.pending.delete(id); }
    }
    let n = 0;
    for (const p of S.peers.values()) if (p.open) n++;
    const wantOffers = n < MAX_PEERS ? (first ? 3 : 2) : 0;
    const offers = [];
    try {
      for (let i = 0; i < wantOffers; i++) offers.push(await makeOffer());
    } catch (_) {}
    if (!S) return;
    sendAll({
      action: 'announce', info_hash: S.infoHash, peer_id: S.myId, numwant: Math.max(offers.length, 1),
      offers, uploaded: 0, downloaded: 0, left: 0, event: first ? 'started' : undefined
    });
  }

  async function handleOffer(ws, m) {
    if (m.peer_id === S.myId || !m.offer || S.answered.has(m.offer_id)) return;
    const known = S.peers.get(m.peer_id);
    if (known && known.open) return;
    let n = 0;
    for (const p of S.peers.values()) if (p.open) n++;
    if (n >= MAX_PEERS) return;
    S.answered.add(m.offer_id);
    if (S.answered.size > 400) S.answered.clear();

    const pc = new RTCPeerConnection(RTC_CFG);
    pc.ondatachannel = (e) => attach(pc, e.channel, m.peer_id, 'answerer');
    try {
      await pc.setRemoteDescription(m.offer);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await iceDone(pc, 900);
      if (!S) { pc.close(); return; }
      const msg = JSON.stringify({
        action: 'announce', info_hash: S.infoHash, peer_id: S.myId, to_peer_id: m.peer_id,
        offer_id: m.offer_id, answer: { type: 'answer', sdp: pc.localDescription.sdp }
      });
      if (ws.readyState === 1) ws.send(msg);
      else sendAll(JSON.parse(msg));
      setTimeout(() => { if (pc.connectionState !== 'connected') { try { pc.close(); } catch (_) {} } }, 25000);
    } catch (_) {
      try { pc.close(); } catch (_) {}
    }
  }

  async function handleAnswer(m) {
    const p = S.pending.get(m.offer_id);
    if (!p || m.peer_id === S.myId) return;
    S.pending.delete(m.offer_id);
    try {
      await p.pc.setRemoteDescription(m.answer);
      attach(p.pc, p.dc, m.peer_id, 'offerer');
    } catch (_) {
      try { p.pc.close(); } catch (_) {}
    }
  }

  function openTracker(url) {
    if (!S || S.closed) return;
    let ws;
    try { ws = new WebSocket(url); } catch (_) { return; }
    S.sockets.set(url, ws);
    ws.onopen = () => { emitStatus(); announceCycle(true); };
    ws.onmessage = (ev) => {
      if (!S) return;
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (!m || m.info_hash !== S.infoHash) return;
      if (m.offer && m.offer_id) handleOffer(ws, m);
      else if (m.answer && m.offer_id) handleAnswer(m);
    };
    const retry = () => {
      emitStatus();
      setTimeout(() => { if (S && !S.closed && S.sockets.get(url) === ws) openTracker(url); }, 6000);
    };
    ws.onclose = retry;
    ws.onerror = () => { try { ws.close(); } catch (_) {} };
  }

  async function join(code, opts) {
    leave();
    code = normCode(code);
    if (!supported || code.length < 3) return false;
    S = {
      code, opts, name: cleanName(opts.name), myId: randId(20), infoHash: await hashRoom(code),
      sockets: new Map(), pending: new Map(), peers: new Map(), answered: new Set(),
      bc: null, bcPeers: new Map(), closed: false, timer: 0
    };
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('poudreuse-' + code);
        S.bc = bc;
        bc.onmessage = (ev) => {
          const m = ev.data;
          if (!S || !m || m.id === S.myId) return;
          if (m.t === 'h') {
            const first = !S.bcPeers.has(m.id);
            const info = { id: m.id, name: cleanName(m.name), meta: m.meta || {} };
            S.bcPeers.set(m.id, info);
            if (S.opts.onHello) S.opts.onHello(m.id, info);
            if (first) bc.postMessage({ t: 'h', id: S.myId, name: S.name, meta: S.opts.getMeta ? S.opts.getMeta() : {} });
            emitStatus();
          } else if (m.t === 's' && Array.isArray(m.d)) {
            if (S.opts.onState) S.opts.onState(m.id, m.d);
          } else if (m.t === 'bye') {
            if (S.bcPeers.delete(m.id)) {
              if (!S.peers.has(m.id) && S.opts.onLeave) S.opts.onLeave(m.id);
              emitStatus();
            }
          }
        };
        bc.postMessage({ t: 'h', id: S.myId, name: S.name, meta: S.opts.getMeta ? S.opts.getMeta() : {} });
      } catch (_) {}
    }
    for (const u of TRACKERS) openTracker(u);
    setTimeout(() => { if (S && !S.closed) announceCycle(false); }, 2800);
    S.timer = setInterval(() => announceCycle(false), 7000);
    emitStatus();
    return true;
  }

  function leave() {
    if (!S) return;
    const s = S;
    S = null;
    s.closed = true;
    clearInterval(s.timer);
    if (s.bc) { try { s.bc.postMessage({ t: 'bye', id: s.myId }); s.bc.close(); } catch (_) {} }
    for (const p of s.peers.values()) { p.dropped = true; try { p.dc.close(); p.pc.close(); } catch (_) {} }
    for (const p of s.pending.values()) { try { p.pc.close(); } catch (_) {} }
    for (const ws of s.sockets.values()) { try { ws.onclose = null; ws.close(); } catch (_) {} }
  }

  function sendState(arr) {
    if (!S) return;
    if (S.bc) { try { S.bc.postMessage({ t: 's', id: S.myId, d: arr }); } catch (_) {} }
    const txt = JSON.stringify({ t: 's', d: arr });
    for (const p of S.peers.values()) {
      if (p.open && p.dc.readyState === 'open' && p.dc.bufferedAmount < 65536) { try { p.dc.send(txt); } catch (_) {} }
    }
  }

  function sendMeta() {
    if (!S) return;
    const meta = S.opts.getMeta ? S.opts.getMeta() : {};
    if (S.bc) { try { S.bc.postMessage({ t: 'h', id: S.myId, name: S.name, meta }); } catch (_) {} }
    const txt = JSON.stringify({ t: 'h', id: S.myId, name: S.name, meta });
    for (const p of S.peers.values()) if (p.open && p.dc.readyState === 'open') { try { p.dc.send(txt); } catch (_) {} }
  }

  function generateCode() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const a = crypto.getRandomValues(new Uint8Array(5));
    let s = '';
    for (let i = 0; i < 5; i++) s += c[a[i] % c.length];
    return s;
  }

  return {
    supported, join, leave, sendState, sendMeta, generateCode, normCode, cleanName,
    isActive: () => !!S,
    myId: () => (S ? S.myId : ''),
    code: () => (S ? S.code : '')
  };
})();
