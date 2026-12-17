/* src/social.js — Profil joueur (pseudo + code ami #XXXXXX), présence en ligne, amis, messages privés et invitations */
const AlpineSocial = (() => {
  const STORAGE_KEY = 'vertige.social.v1';

  function genUid() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const a = crypto.getRandomValues(new Uint8Array(6));
      for (let i = 0; i < 6; i++) s += c[a[i] % c.length];
    } else {
      for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    }
    return s;
  }

  function normCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function cleanName(raw) {
    return String(raw || '').replace(/[<>&"'`#]/g, '').trim().slice(0, 14);
  }

  function load() {
    const base = {
      uid: genUid(),
      name: '',
      friends: [],
      requests: [],
      dms: {},
      unread: {}
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const uid = normCode(d.uid);
        if (uid.length >= 4) base.uid = uid;
        if (typeof d.name === 'string') base.name = cleanName(d.name);
        if (Array.isArray(d.friends)) {
          const seen = new Set();
          for (const f of d.friends) {
            const c = normCode(f && f.uid);
            if (c.length >= 4 && c !== base.uid && !seen.has(c)) {
              seen.add(c);
              base.friends.push({ uid: c, name: cleanName(f.name) || c, plv: Math.max(1, Number(f.plv) | 0 || 1) });
            }
          }
        }
        if (Array.isArray(d.requests)) {
          const seen = new Set();
          for (const r of d.requests) {
            const c = normCode(r && r.uid);
            if (c.length >= 4 && c !== base.uid && !seen.has(c)) {
              seen.add(c);
              base.requests.push({ uid: c, name: cleanName(r.name) || c, plv: Math.max(1, Number(r.plv) | 0 || 1), ts: Number(r.ts) || Date.now() });
            }
          }
        }
        if (d.dms && typeof d.dms === 'object') {
          for (const [k, arr] of Object.entries(d.dms)) {
            const c = normCode(k);
            if (c.length >= 4 && Array.isArray(arr)) {
              base.dms[c] = arr.slice(-40).map((m) => ({
                from: normCode(m.from),
                name: cleanName(m.name) || 'Skieur',
                txt: String(m.txt || '').slice(0, 180),
                ts: Number(m.ts) || Date.now()
              })).filter((m) => m.txt);
            }
          }
        }
        if (d.unread && typeof d.unread === 'object') {
          for (const [k, v] of Object.entries(d.unread)) {
            const c = normCode(k);
            if (c.length >= 4 && Number(v) > 0) base.unread[c] = Math.min(99, Number(v) | 0);
          }
        }
      } else {
        // Migration douce d'un pseudo déjà choisi en multijoueur
        const legacy = cleanName(localStorage.getItem('poudreuse.name') || '');
        if (legacy && legacy.toLowerCase() !== 'skieur') base.name = legacy;
      }
    } catch (_) {}
    persist(base);
    return base;
  }

  function persist(obj) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(obj)); } catch (_) {}
  }

  const data = load();
  const presence = new Map();
  let ws = null;
  let connected = false;
  let retryMs = 1500;
  let retryTimer = 0;
  let pingTimer = 0;
  let liveState = { plv: 1, pts: 0, state: 'menu', room: '', map: 3 };
  let leaderboard = { total: 0, online: 0, entries: [], loaded: false, synced: false };
  let lbFetchInFlight = false;
  let cbs = {
    onChange: null,
    onInvite: null,
    onDM: null,
    onRequest: null,
    onLookup: null,
    onNotice: null,
    onLeaderboard: null
  };

  function isLocalTestAgainstProd(base) {
    if (typeof location === 'undefined') return false;
    const h = location.hostname;
    if (h !== '127.0.0.1' && h !== 'localhost') return false;
    return /steep\.nino-chevalier\.workers\.dev/i.test(base);
  }

  function getHttpBase() {
    const base = typeof AlpineNet !== 'undefined' && AlpineNet.getRelayUrl ? AlpineNet.getRelayUrl() : '';
    if (!base) return '';
    if (base.startsWith('wss://')) return 'https://' + base.slice(6);
    if (base.startsWith('ws://')) return 'http://' + base.slice(5);
    return base;
  }

  function applyLeaderboardPayload(m) {
    const raw = Array.isArray(m && m.entries) ? m.entries : [];
    const entries = raw.map((it) => {
      const uid = normCode(it && it.uid);
      if (uid.length < 4) return null;
      return {
        uid,
        name: cleanName(it && it.name) || 'Skieur',
        pts: Math.max(0, Math.min(999999999, Math.floor(Number(it && it.pts) || 0))),
        plv: Math.max(1, Math.min(999, (Number(it && it.plv) | 0) || 1)),
        online: Boolean(it && it.online)
      };
    }).filter(Boolean);
    leaderboard = {
      total: Math.max(entries.length, Number(m && m.total) | 0 || 0),
      online: Math.max(0, Number(m && m.online) | 0 || 0),
      entries,
      loaded: true,
      synced: true
    };
    if (cbs.onLeaderboard) cbs.onLeaderboard(leaderboard);
  }

  async function fetchLeaderboard() {
    const httpBase = getHttpBase();
    if (!httpBase || isLocalTestAgainstProd(httpBase) || typeof fetch !== 'function' || lbFetchInFlight) {
      if (!leaderboard.loaded) {
        leaderboard = { ...leaderboard, loaded: true };
        if (cbs.onLeaderboard) cbs.onLeaderboard(leaderboard);
      }
      return leaderboard;
    }
    lbFetchInFlight = true;
    try {
      const res = await fetch(`${httpBase}/leaderboard`, { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d && Array.isArray(d.entries)) {
          applyLeaderboardPayload(d);
          return leaderboard;
        }
      }
    } catch (_) {} finally {
      lbFetchInFlight = false;
    }
    if (!leaderboard.loaded) {
      leaderboard = { ...leaderboard, loaded: true };
      if (cbs.onLeaderboard) cbs.onLeaderboard(leaderboard);
    }
    return leaderboard;
  }

  function save() {
    persist(data);
    if (cbs.onChange) cbs.onChange();
  }

  function sendRaw(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch (_) {
      return false;
    }
  }

  function upsertFriend(uid, name, plv) {
    uid = normCode(uid);
    if (uid.length < 4 || uid === data.uid) return null;
    let f = data.friends.find((x) => x.uid === uid);
    if (!f) {
      f = { uid, name: cleanName(name) || uid, plv: Math.max(1, Number(plv) | 0 || 1) };
      data.friends.push(f);
      if (typeof AlpineAccount !== 'undefined') AlpineAccount.touch();
    } else {
      if (name) f.name = cleanName(name) || f.name;
      if (plv) f.plv = Math.max(1, Number(plv) | 0 || f.plv);
    }
    return f;
  }

  function pushDM(friendUid, msg) {
    friendUid = normCode(friendUid);
    if (friendUid.length < 4) return;
    if (!data.dms[friendUid]) data.dms[friendUid] = [];
    data.dms[friendUid].push(msg);
    if (data.dms[friendUid].length > 40) data.dms[friendUid].splice(0, data.dms[friendUid].length - 40);
  }

  function sendAuth() {
    sendRaw({
      t: 'auth',
      uid: data.uid,
      name: data.name || 'Skieur',
      plv: liveState.plv,
      pts: liveState.pts,
      state: liveState.state,
      room: liveState.room,
      map: liveState.map,
      friends: data.friends.map((f) => f.uid)
    });
  }

  function openSocket() {
    if (typeof WebSocket === 'undefined') return;
    const base = typeof AlpineNet !== 'undefined' && AlpineNet.getRelayUrl ? AlpineNet.getRelayUrl() : '';
    if (!base || isLocalTestAgainstProd(base)) return;

    clearTimeout(retryTimer);
    retryTimer = 0;
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); } catch (_) {}
      ws = null;
    }

    let sock;
    try {
      sock = new WebSocket(`${base}/social`);
    } catch (_) {
      scheduleReconnect();
      return;
    }
    ws = sock;

    sock.onopen = () => {
      if (ws !== sock) { try { sock.close(); } catch (_) {} return; }
      connected = true;
      retryMs = 1500;
      sendAuth();
      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws === sock && sock.readyState === 1) {
          try { sock.send('{"t":"ping"}'); } catch (_) {}
        }
      }, 25000);
      if (cbs.onChange) cbs.onChange();
    };

    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (!m || typeof m !== 'object') return;

      if (m.t === 'presence' && Array.isArray(m.list)) {
        presence.clear();
        for (const it of m.list) {
          const uid = normCode(it && it.uid);
          if (!uid) continue;
          presence.set(uid, {
            online: true,
            state: it.state || 'menu',
            room: normCode(it.room),
            map: Number(it.map) || 0
          });
          const f = data.friends.find((x) => x.uid === uid);
          if (f) {
            if (it.name) f.name = cleanName(it.name) || f.name;
            if (it.plv) f.plv = Math.max(1, Number(it.plv) | 0 || f.plv);
          }
        }
        save();
      } else if (m.t === 'friend_status') {
        const uid = normCode(m.uid);
        if (!uid) return;
        if (m.online) {
          presence.set(uid, {
            online: true,
            state: m.state || 'menu',
            room: normCode(m.room),
            map: Number(m.map) || 0
          });
        } else {
          presence.delete(uid);
        }
        const f = data.friends.find((x) => x.uid === uid);
        if (f) {
          if (m.name) f.name = cleanName(m.name) || f.name;
          if (m.plv) f.plv = Math.max(1, Number(m.plv) | 0 || f.plv);
        }
        save();
      } else if (m.t === 'lookup_res') {
        if (cbs.onLookup) cbs.onLookup(String(m.query || ''), Array.isArray(m.results) ? m.results : []);
      } else if (m.t === 'friend_req') {
        const from = normCode(m.from);
        if (from.length < 4 || from === data.uid) return;
        if (data.friends.some((x) => x.uid === from)) {
          // Déjà ami : confirmer silencieusement
          sendRaw({ t: 'friend_acc', to: from });
          return;
        }
        const existing = data.requests.find((r) => r.uid === from);
        if (existing) {
          existing.name = cleanName(m.name) || existing.name;
          existing.plv = Math.max(1, Number(m.plv) | 0 || existing.plv);
          existing.ts = Number(m.ts) || Date.now();
        } else {
          data.requests.push({
            uid: from,
            name: cleanName(m.name) || from,
            plv: Math.max(1, Number(m.plv) | 0 || 1),
            ts: Number(m.ts) || Date.now()
          });
        }
        save();
        if (cbs.onRequest) cbs.onRequest({ uid: from, name: cleanName(m.name) || from, plv: Number(m.plv) || 1 });
      } else if (m.t === 'friend_req_ack') {
        if (cbs.onNotice) {
          cbs.onNotice(m.online ? `Demande envoyée à #${m.to}` : `Demande mise en attente pour #${m.to}`);
        }
      } else if (m.t === 'friend_acc') {
        const from = normCode(m.from);
        if (from.length < 4 || from === data.uid) return;
        const f = upsertFriend(from, m.name, m.plv);
        data.requests = data.requests.filter((r) => r.uid !== from);
        if (m.state && m.state !== 'offline') {
          presence.set(from, {
            online: true,
            state: m.state || 'menu',
            room: normCode(m.room),
            map: Number(m.map) || 0
          });
        }
        save();
        sendRaw({ t: 'friends_sync', friends: data.friends.map((x) => x.uid) });
        if (cbs.onNotice && f) cbs.onNotice(`${f.name} a accepté ta demande d’ami !`);
      } else if (m.t === 'dm') {
        const from = normCode(m.from);
        const txt = String(m.txt || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
        if (from.length < 4 || !txt) return;
        const senderName = cleanName(m.name) || from;
        upsertFriend(from, senderName, m.plv);
        const msg = { from, name: senderName, txt, ts: Number(m.ts) || Date.now() };
        pushDM(from, msg);
        data.unread[from] = Math.min(99, (data.unread[from] || 0) + 1);
        save();
        if (cbs.onDM) cbs.onDM(from, msg);
      } else if (m.t === 'invite') {
        const from = normCode(m.from);
        const room = normCode(m.room);
        if (from.length < 4 || room.length < 3) return;
        const inv = {
          from,
          name: cleanName(m.name) || from,
          plv: Math.max(1, Number(m.plv) | 0 || 1),
          room,
          map: Number(m.map) || 0,
          ts: Number(m.ts) || Date.now()
        };
        if (cbs.onInvite) cbs.onInvite(inv);
      } else if (m.t === 'invite_ack') {
        if (cbs.onNotice) {
          cbs.onNotice(m.sent ? 'Invitation envoyée !' : 'Cet ami est hors ligne.');
        }
      } else if (m.t === 'leaderboard') {
        applyLeaderboardPayload(m);
      }
    };

    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      connected = false;
      clearInterval(pingTimer);
      pingTimer = 0;
      presence.clear();
      if (cbs.onChange) cbs.onChange();
      scheduleReconnect();
    };

    sock.onerror = () => {
      try { sock.close(); } catch (_) {}
    };
  }

  function scheduleReconnect() {
    clearTimeout(retryTimer);
    const delay = retryMs;
    retryMs = Math.min(10000, Math.round(retryMs * 1.8));
    retryTimer = setTimeout(openSocket, delay);
  }

  function connect(callbacks = {}) {
    cbs = { ...cbs, ...callbacks };
    fetchLeaderboard();
    openSocket();
  }

  function requestLeaderboard() {
    const sent = sendRaw({ t: 'lb_get' });
    if (!sent) fetchLeaderboard();
    return sent;
  }

  function setName(raw) {
    const clean = cleanName(raw);
    if (clean.length < 2) return '';
    data.name = clean;
    try { localStorage.setItem('poudreuse.name', clean); } catch (_) {}
    save();
    sendRaw({ t: 'status', name: clean, plv: liveState.plv, pts: liveState.pts, state: liveState.state, room: liveState.room, map: liveState.map });
    return clean;
  }

  function updateStatus(patch = {}) {
    liveState = { ...liveState, ...patch };
    sendRaw({
      t: 'status',
      name: data.name || 'Skieur',
      plv: liveState.plv,
      pts: liveState.pts,
      state: liveState.state,
      room: liveState.room,
      map: liveState.map
    });
  }

  function searchOnline(query) {
    const q = String(query || '').trim();
    if (q.length < 2) {
      if (cbs.onLookup) cbs.onLookup(q, []);
      return false;
    }
    return sendRaw({ t: 'lookup', query: q });
  }

  function sendFriendRequest(rawCode, knownName) {
    const to = normCode(rawCode);
    if (to.length < 4 || to === data.uid) return false;
    // Si on a déjà une demande entrante de ce joueur, on l'accepte directement
    if (data.requests.some((r) => r.uid === to)) {
      return acceptRequest(to);
    }
    upsertFriend(to, knownName || to, 1);
    save();
    sendRaw({ t: 'friends_sync', friends: data.friends.map((x) => x.uid) });
    sendRaw({ t: 'friend_req', to });
    return true;
  }

  function acceptRequest(fromUid) {
    const from = normCode(fromUid);
    const req = data.requests.find((r) => r.uid === from);
    upsertFriend(from, req ? req.name : from, req ? req.plv : 1);
    data.requests = data.requests.filter((r) => r.uid !== from);
    save();
    sendRaw({ t: 'friend_acc', to: from });
    sendRaw({ t: 'friends_sync', friends: data.friends.map((x) => x.uid) });
    return true;
  }

  function declineRequest(fromUid) {
    const from = normCode(fromUid);
    data.requests = data.requests.filter((r) => r.uid !== from);
    save();
  }

  function removeFriend(uid) {
    uid = normCode(uid);
    data.friends = data.friends.filter((f) => f.uid !== uid);
    delete data.unread[uid];
    presence.delete(uid);
    if (typeof AlpineAccount !== 'undefined') AlpineAccount.touch();
    save();
    sendRaw({ t: 'friends_sync', friends: data.friends.map((x) => x.uid) });
  }

  function sendDM(toUid, rawTxt) {
    const to = normCode(toUid);
    const txt = String(rawTxt || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
    if (to.length < 4 || !txt) return null;
    const msg = { from: data.uid, name: data.name || 'Skieur', txt, ts: Date.now() };
    pushDM(to, msg);
    save();
    sendRaw({ t: 'dm', to, txt });
    return msg;
  }

  function sendInvite(toUid, roomCode, mapIdx) {
    const to = normCode(toUid);
    const room = normCode(roomCode);
    if (to.length < 4 || room.length < 3) return false;
    return sendRaw({ t: 'invite', to, room, map: Number(mapIdx) || 0 });
  }

  function getFriends() {
    return data.friends.map((f) => {
      const p = presence.get(f.uid);
      return {
        uid: f.uid,
        name: f.name,
        plv: f.plv,
        online: Boolean(p && p.online),
        state: p ? p.state : 'offline',
        room: p ? p.room : '',
        map: p ? p.map : 0,
        unread: data.unread[f.uid] || 0
      };
    }).sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.unread !== b.unread) return b.unread - a.unread;
      return a.name.localeCompare(b.name, 'fr');
    });
  }

  function markRead(uid) {
    uid = normCode(uid);
    if (data.unread[uid]) {
      delete data.unread[uid];
      save();
    }
  }

  function getOnlineCount() {
    let n = 0;
    for (const f of data.friends) {
      if (presence.has(f.uid)) n++;
    }
    return n;
  }

  function getTotalUnread() {
    let n = data.requests.length;
    for (const v of Object.values(data.unread)) n += (Number(v) || 0);
    return n;
  }

  return {
    normCode,
    cleanName,
    connect,
    setName,
    updateStatus,
    searchOnline,
    sendFriendRequest,
    acceptRequest,
    declineRequest,
    removeFriend,
    sendDM,
    sendInvite,
    getFriends,
    getRequests: () => data.requests.slice(),
    getDMs: (uid) => (data.dms[normCode(uid)] || []).slice(),
    markRead,
    getOnlineCount,
    getTotalUnread,
    fetchLeaderboard,
    requestLeaderboard,
    getLeaderboard: () => leaderboard,
    isConnected: () => connected,
    needsName: () => !data.name,
    getProfile: () => ({ uid: data.uid, name: data.name || 'Skieur', rawName: data.name })
  };
})();
