import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 8;
const MAX_MSG_BYTES = 8192;
const BLOCKED_LB_UIDS = new Set(["TEST3D", "TTQS7N"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

const PBKDF2_ITER = 100000;
const MAX_SAVE_CHARS = 200000;

function validAccName(raw) {
  const n = String(raw || "").replace(/[<>&"'`#]/g, "").trim();
  if (/\s/.test(n)) return "";
  if (n.length < 2 || n.length > 14) return "";
  if (n.toLowerCase() === "skieur") return "";
  return n;
}

function accKey(name) {
  return "acc:" + String(name).toLowerCase();
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}

function genUid() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  let s = "";
  for (let i = 0; i < 6; i++) s += c[a[i] % c.length];
  return s;
}

async function hashPass(pass, saltHex) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(String(pass)), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return toHex(bits);
}

function normCode(raw) {
  return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

function cleanName(raw) {
  return String(raw || "").replace(/[<>&"'`]/g, "").trim().slice(0, 14) || "Skieur";
}

function cleanChatText(raw) {
  return String(raw || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 180);
}

function makePeerId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (/^\/(leaderboard|auth|admin)\/?$/i.test(url.pathname)) {
      const id = env.ROOMS.idFromName("__SOCIAL_HUB__");
      const stub = env.ROOMS.get(id);
      return stub.fetch(request);
    }

    if (/^\/social\/?$/i.test(url.pathname)) {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", {
          status: 426,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "text/plain; charset=utf-8"
          }
        });
      }
      const id = env.ROOMS.idFromName("__SOCIAL_HUB__");
      const stub = env.ROOMS.get(id);
      return stub.fetch(request);
    }

    const match = url.pathname.match(/^\/(?:room|ws)\/([^/]+)\/?$/i);
    const queryCode = url.searchParams.get("room") || url.searchParams.get("s");

    if (!match && !queryCode) {
      if (url.pathname === "/" || url.pathname === "/health") {
        return jsonResponse({
          ok: true,
          service: "poudreuse-relay",
          protocol: "wss",
          usage: "wss://<host>/room/<CODE>",
          social: "wss://<host>/social",
          leaderboard: "https://<host>/leaderboard"
        }, 200);
      }
      return jsonResponse({ error: "not_found" }, 404);
    }

    let rawCode = queryCode;
    if (match) {
      try {
        rawCode = decodeURIComponent(match[1]);
      } catch (_) {
        rawCode = match[1];
      }
    }

    const code = normCode(rawCode);
    if (code.length < 3 || code.length > 12) {
      return jsonResponse({ error: "invalid_room_code" }, 400);
    }

    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", {
        status: 426,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
    }

    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    return stub.fetch(request);
  }
};

export class SkiRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this._lbMap = null;
    this._lbLastBroadcast = 0;
    if (
      typeof WebSocketRequestResponsePair !== "undefined" &&
      typeof this.ctx.setWebSocketAutoResponse === "function"
    ) {
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}')
      );
    }
  }

  async loadLeaderboard() {
    if (this._lbMap) return this._lbMap;
    const map = new Map();
    let hadBlocked = false;
    if (this.ctx.storage && typeof this.ctx.storage.get === "function") {
      try {
        const stored = await this.ctx.storage.get("leaderboard:v1");
        if (Array.isArray(stored)) {
          for (const it of stored) {
            const uid = normCode(it && it.uid);
            if (uid.length < 4) continue;
            if (BLOCKED_LB_UIDS.has(uid)) {
              hadBlocked = true;
              continue;
            }
            const pts = Math.max(0, Math.min(999999999, Math.floor(Number(it && it.pts) || 0)));
            const plv = Math.max(1, Math.min(999, (Number(it && it.plv) | 0) || 1));
            const name = cleanName(it && it.name);
            const ts = Number(it && it.ts) || 0;
            map.set(uid, { uid, name, pts, plv, ts });
          }
        }
      } catch (_) {}
    }
    this._lbMap = map;
    if (hadBlocked) {
      if (this.ctx.storage && typeof this.ctx.storage.put === "function") {
        try {
          await this.ctx.storage.put("leaderboard:v1", Array.from(map.values()));
        } catch (_) {}
      }
      this.broadcastLeaderboard(map, null, true);
    }
    return map;
  }

  getOnlineSocialUids() {
    const online = new Set();
    for (const sock of this.ctx.getWebSockets()) {
      const att = sock.deserializeAttachment();
      if (att && att.kind === "social" && !att.closed && att.uid) {
        online.add(att.uid);
      }
    }
    return online;
  }

  buildLeaderboardPayload(map, limit = 250) {
    const onlineSet = this.getOnlineSocialUids();
    const sorted = Array.from(map.values())
      .filter((e) => !BLOCKED_LB_UIDS.has(e.uid))
      .sort((a, b) => {
        if (b.pts !== a.pts) return b.pts - a.pts;
        if (b.plv !== a.plv) return b.plv - a.plv;
        return (a.ts || 0) - (b.ts || 0);
      });
    const entries = sorted.slice(0, limit).map((e) => ({
      uid: e.uid,
      name: e.name,
      pts: e.pts,
      plv: e.plv,
      online: onlineSet.has(e.uid)
    }));
    return {
      total: sorted.length,
      online: onlineSet.size,
      entries
    };
  }

  async upsertLeaderboard(uid, name, pts, plv) {
    uid = normCode(uid);
    if (uid.length < 4 || BLOCKED_LB_UIDS.has(uid)) return { changed: false, map: await this.loadLeaderboard() };
    const cleanedName = cleanName(name);
    const cleanPts = Math.max(0, Math.min(999999999, Math.floor(Number(pts) || 0)));
    const cleanPlv = Math.max(1, Math.min(999, (Number(plv) | 0) || 1));

    const map = await this.loadLeaderboard();
    const prev = map.get(uid);
    if (!prev && cleanPts <= 0 && cleanedName === "Skieur") {
      return { changed: false, map };
    }

    const nextPts = prev ? Math.max(prev.pts, cleanPts) : cleanPts;
    const nextPlv = prev ? Math.max(prev.plv, cleanPlv) : cleanPlv;
    const nextName = (cleanedName !== "Skieur" || !prev) ? cleanedName : prev.name;

    if (prev && prev.pts === nextPts && prev.plv === nextPlv && prev.name === nextName) {
      return { changed: false, map };
    }

    map.set(uid, {
      uid,
      name: nextName,
      pts: nextPts,
      plv: nextPlv,
      ts: prev ? prev.ts : Date.now()
    });

    let arr = Array.from(map.values()).sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      if (b.plv !== a.plv) return b.plv - a.plv;
      return (a.ts || 0) - (b.ts || 0);
    });
    if (map.size > 300) {
      arr = arr.slice(0, 250);
      map.clear();
      for (const e of arr) map.set(e.uid, e);
    }

    if (this.ctx.storage && typeof this.ctx.storage.put === "function") {
      try {
        await this.ctx.storage.put("leaderboard:v1", arr);
      } catch (_) {}
    }
    return { changed: true, map };
  }

  sendLeaderboardTo(ws, map) {
    try {
      ws.send(JSON.stringify({ t: "leaderboard", ...this.buildLeaderboardPayload(map, 250) }));
    } catch (_) {}
  }

  broadcastLeaderboard(map, excludeWs = null, force = false) {
    const now = Date.now();
    if (!force && now - this._lbLastBroadcast < 2000) return;
    this._lbLastBroadcast = now;
    const msg = JSON.stringify({ t: "leaderboard", ...this.buildLeaderboardPayload(map, 250) });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === excludeWs) continue;
      const att = sock.deserializeAttachment();
      if (att && att.kind === "social" && !att.closed) {
        try { sock.send(msg); } catch (_) {}
      }
    }
  }

  async guardName(uid, name) {
    // Un pseudo de compte ne peut pas être utilisé par un autre joueur
    const clean = cleanName(name);
    if (clean === "Skieur") return clean;
    try {
      const rec = await this.ctx.storage.get(accKey(clean));
      if (rec && rec.uid !== uid) return "Skieur";
    } catch (_) {}
    return clean;
  }

  async handleAuth(request) {
    if (request.method !== "POST") return jsonResponse({ ok: false, error: "method" }, 405);
    let b;
    try {
      const txt = await request.text();
      if (txt.length > MAX_SAVE_CHARS + 2000) return jsonResponse({ ok: false, error: "too_big" }, 413);
      b = JSON.parse(txt);
    } catch (_) {
      return jsonResponse({ ok: false, error: "bad_json" }, 400);
    }
    if (!b || typeof b !== "object") return jsonResponse({ ok: false, error: "bad_json" }, 400);
    const st = this.ctx.storage;
    const action = String(b.action || "");

    const cleanSave = (s) => {
      if (!s || typeof s !== "object" || Array.isArray(s)) return null;
      const out = JSON.stringify(s);
      if (out.length > MAX_SAVE_CHARS) return null;
      return JSON.parse(out);
    };
    const publicRec = (rec, token) => ({
      ok: true,
      token,
      name: rec.name,
      uid: rec.uid,
      ts: rec.ts || 0,
      save: rec.save || null
    });
    const newToken = async (key) => {
      const token = randHex(24);
      await st.put("tok:" + token, key);
      return token;
    };

    if (action === "check") {
      const name = validAccName(b.name);
      if (!name) return jsonResponse({ ok: false, error: "bad_name" });
      const rec = await st.get(accKey(name));
      return jsonResponse({ ok: true, available: !rec });
    }

    if (action === "register") {
      const name = validAccName(b.name);
      const pass = String(b.pass || "");
      if (/\s/.test(pass)) return jsonResponse({ ok: false, error: "bad_pass" });
      if (!name) return jsonResponse({ ok: false, error: "bad_name" });
      if (pass.length < 4 || pass.length > 64) return jsonResponse({ ok: false, error: "bad_pass" });
      const key = accKey(name);
      if (await st.get(key)) return jsonResponse({ ok: false, error: "name_taken" });
      let uid = normCode(b.uid);
      if (uid.length < 4 || uid.length > 12 || BLOCKED_LB_UIDS.has(uid) || (await st.get("uid:" + uid))) uid = genUid();
      while (await st.get("uid:" + uid)) uid = genUid();
      const salt = randHex(16);
      const rec = {
        name,
        uid,
        salt,
        hash: await hashPass(pass, salt),
        save: cleanSave(b.save),
        ts: Number(b.ts) || Date.now(),
        created: Date.now()
      };
      await st.put(key, rec);
      await st.put("uid:" + uid, key);
      return jsonResponse(publicRec(rec, await newToken(key)));
    }

    if (action === "login") {
      const name = validAccName(b.name);
      if (!name) return jsonResponse({ ok: false, error: "bad_login" });
      const key = accKey(name);
      const rec = await st.get(key);
      if (!rec) return jsonResponse({ ok: false, error: "bad_login" });
      const h = await hashPass(String(b.pass || ""), rec.salt);
      if (h !== rec.hash) return jsonResponse({ ok: false, error: "bad_login" });
      return jsonResponse(publicRec(rec, await newToken(key)));
    }

    const token = String(b.token || "");
    const key = token ? await st.get("tok:" + token) : null;
    const rec = key ? await st.get(key) : null;
    if (!rec) return jsonResponse({ ok: false, error: "bad_session" }, 401);

    if (action === "session") {
      return jsonResponse(publicRec(rec, token));
    }
    if (action === "save") {
      const s = cleanSave(b.save);
      if (!s) return jsonResponse({ ok: false, error: "bad_save" });
      const ts = Number(b.ts) || Date.now();
      if (ts >= (rec.ts || 0)) {
        rec.save = s;
        rec.ts = ts;
        await st.put(key, rec);
      }
      return jsonResponse({ ok: true, ts: rec.ts });
    }
    if (action === "logout") {
      await st.delete("tok:" + token);
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ ok: false, error: "bad_action" }, 400);
  }

  async handleAdmin(request) {
    if (request.method !== "POST") return jsonResponse({ ok: false, error: "method" }, 405);
    const expected = String(this.env?.ADMIN_KEY || "");
    if (!expected) return jsonResponse({ ok: false, error: "admin_not_configured" }, 403);
    let b;
    try { b = await request.json(); } catch (_) { return jsonResponse({ ok: false, error: "bad_json" }, 400); }
    if (!b || typeof b !== "object") return jsonResponse({ ok: false, error: "bad_json" }, 400);
    if (String(b.key || "") !== expected) return jsonResponse({ ok: false, error: "bad_admin_key" }, 403);

    const action = String(b.action || "");
    const st = this.ctx.storage;

    if (action === "ping") {
      return jsonResponse({ ok: true });
    }

    if (action === "list") {
      const accMap = await st.list({ prefix: "acc:" });
      const accounts = [];
      const uidToAcc = new Map();
      for (const [, rec] of accMap.entries()) {
        if (!rec || typeof rec !== "object") continue;
        if (rec.uid) uidToAcc.set(rec.uid, rec.name || "");
        const shop = rec.save && rec.save.shop && typeof rec.save.shop === "object" ? rec.save.shop : {};
        const skinsCount =
          (Array.isArray(shop.ownedSkis) ? shop.ownedSkis.length : 0) +
          (Array.isArray(shop.ownedBoards) ? shop.ownedBoards.length : 0) +
          (Array.isArray(shop.ownedChars) ? shop.ownedChars.length : 0);
        accounts.push({
          name: rec.name || "",
          uid: rec.uid || "",
          ts: Number(rec.ts) || 0,
          created: Number(rec.created) || 0,
          bank: Number(shop.bank) || 0,
          totalPts: Number(shop.totalPts) || 0,
          xp: Number(shop.xp) || 0,
          gear: shop.gear || "ski",
          skinsCount
        });
      }
      accounts.sort((a, b2) => b2.totalPts - a.totalPts || b2.ts - a.ts);
      const lbMap = await this.loadLeaderboard();
      const lb = this.buildLeaderboardPayload(lbMap, 500);
      const lbAnnotated = lb.entries.map((e) => ({
        ...e,
        hasAccount: uidToAcc.has(e.uid),
        accName: uidToAcc.get(e.uid) || ""
      }));
      return jsonResponse({ ok: true, accounts, lb: lbAnnotated, online: lb.online });
    }

    if (action === "impersonate") {
      const k = accKey(String(b.name || "").trim());
      const rec = await st.get(k);
      if (!rec) return jsonResponse({ ok: false, error: "not_found" }, 404);
      const token = randHex(24);
      await st.put("tok:" + token, k);
      return jsonResponse({
        ok: true,
        token,
        name: rec.name,
        uid: rec.uid,
        ts: rec.ts || 0,
        save: rec.save || null
      });
    }

    if (action === "update_save") {
      const k = accKey(String(b.name || "").trim());
      const rec = await st.get(k);
      if (!rec) return jsonResponse({ ok: false, error: "not_found" }, 404);
      const nextShop = b.shop && typeof b.shop === "object" ? b.shop : null;
      if (!nextShop) return jsonResponse({ ok: false, error: "bad_save" }, 400);
      const prevSave = rec.save && typeof rec.save === "object" ? rec.save : {};
      const nextSave = { shop: nextShop, friends: Array.isArray(prevSave.friends) ? prevSave.friends : [] };
      if (JSON.stringify(nextSave).length > 200000) return jsonResponse({ ok: false, error: "too_big" }, 413);
      rec.save = nextSave;
      rec.ts = Date.now();
      await st.put(k, rec);
      if (rec.uid) {
        const lbMap = await this.loadLeaderboard();
        const prevLb = lbMap.get(rec.uid);
        const pts = Math.max(0, Math.min(999999999, Math.floor(Number(nextShop.totalPts) || 0)));
        if (prevLb || pts > 0) {
          lbMap.set(rec.uid, {
            uid: rec.uid,
            name: rec.name || (prevLb && prevLb.name) || "Skieur",
            pts,
            plv: prevLb ? prevLb.plv : 1,
            ts: Date.now()
          });
          await st.put("leaderboard:v1", Array.from(lbMap.values()));
          this.broadcastLeaderboard(lbMap, null, true);
        }
      }
      return jsonResponse({ ok: true, ts: rec.ts });
    }

    if (action === "delete_account") {
      const k = accKey(String(b.name || "").trim());
      const rec = await st.get(k);
      if (!rec) return jsonResponse({ ok: false, error: "not_found" }, 404);
      await st.delete(k);
      if (rec.uid) await st.delete("uid:" + rec.uid);
      const toks = await st.list({ prefix: "tok:" });
      for (const [tk, tv] of toks.entries()) {
        if (tv === k) await st.delete(tk);
      }
      if (rec.uid) {
        const lbMap = await this.loadLeaderboard();
        if (lbMap.delete(rec.uid)) {
          await st.put("leaderboard:v1", Array.from(lbMap.values()));
          this.broadcastLeaderboard(lbMap, null, true);
        }
      }
      return jsonResponse({ ok: true });
    }

    if (action === "delete_lb") {
      const uid = normCode(b.uid);
      if (!uid) return jsonResponse({ ok: false, error: "bad_uid" }, 400);
      const lbMap = await this.loadLeaderboard();
      if (lbMap.delete(uid)) {
        await st.put("leaderboard:v1", Array.from(lbMap.values()));
        this.broadcastLeaderboard(lbMap, null, true);
      }
      return jsonResponse({ ok: true });
    }

    if (action === "set_lb") {
      const uid = normCode(b.uid);
      if (!uid || uid.length < 4) return jsonResponse({ ok: false, error: "bad_uid" }, 400);
      const pts = Math.max(0, Math.min(999999999, Math.floor(Number(b.pts) || 0)));
      const lbMap = await this.loadLeaderboard();
      const prev = lbMap.get(uid);
      const plv = Math.max(1, Math.min(999, (Number(b.plv) | 0) || (prev && prev.plv) || 1));
      const name = cleanName(b.name || (prev && prev.name) || "Skieur");
      lbMap.set(uid, { uid, name, pts, plv, ts: Date.now() });
      await st.put("leaderboard:v1", Array.from(lbMap.values()));
      this.broadcastLeaderboard(lbMap, null, true);
      const accK = await st.get("uid:" + uid);
      if (accK) {
        const rec = await st.get(accK);
        if (rec && rec.save && rec.save.shop) {
          rec.save.shop.totalPts = pts;
          rec.ts = Date.now();
          await st.put(accK, rec);
        }
      }
      return jsonResponse({ ok: true, pts });
    }

    return jsonResponse({ ok: false, error: "bad_action" }, 400);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (/^\/auth\/?$/i.test(url.pathname)) {
      return this.handleAuth(request);
    }
    if (/^\/admin\/?$/i.test(url.pathname)) {
      return this.handleAdmin(request);
    }
    if (/^\/leaderboard\/?$/i.test(url.pathname)) {
      const map = await this.loadLeaderboard();
      const payload = this.buildLeaderboardPayload(map, 250);
      return new Response(JSON.stringify({ ok: true, ...payload }), {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", {
        status: 426,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
    }

    if (/^\/social\/?$/i.test(url.pathname)) {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, ["social"]);
      server.serializeAttachment({
        kind: "social",
        uid: "",
        name: "Skieur",
        plv: 1,
        pts: 0,
        state: "menu",
        room: "",
        map: 3,
        friends: [],
        closed: false
      });
      server.send(JSON.stringify({ t: "ready" }));
      return new Response(null, { status: 101, webSocket: client });
    }

    const existing = this.ctx.getWebSockets();
    let activeCount = 0;
    const peers = [];
    for (const sock of existing) {
      const att = sock.deserializeAttachment();
      if (att && att.closed) continue;
      activeCount++;
      if (att && att.id && att.joined) {
        peers.push({
          id: att.id,
          name: att.name || "Skieur",
          meta: att.meta || {}
        });
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (activeCount >= MAX_PLAYERS) {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id: "", name: "", meta: {}, joined: false, closed: true });
      server.send(JSON.stringify({ t: "err", reason: "room_full", max: MAX_PLAYERS }));
      server.close(4001, "room_full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const peerId = makePeerId();
    this.ctx.acceptWebSocket(server, [peerId]);
    server.serializeAttachment({
      id: peerId,
      name: "Skieur",
      meta: {},
      joined: false,
      closed: false
    });
    server.send(JSON.stringify({ t: "welcome", id: peerId, peers }));

    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(senderWs, payloadText) {
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === senderWs) continue;
      const att = sock.deserializeAttachment();
      if (att && att.closed) continue;
      try {
        sock.send(payloadText);
      } catch (_) {}
    }
  }

  findSocialSocket(uid, excludeWs = null) {
    if (!uid) return null;
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === excludeWs) continue;
      const att = sock.deserializeAttachment();
      if (att && att.kind === "social" && !att.closed && att.uid === uid) return sock;
    }
    return null;
  }

  notifyFriendsOf(att, online, excludeWs = null) {
    if (!att || !att.uid) return;
    const payload = JSON.stringify({
      t: "friend_status",
      uid: att.uid,
      name: att.name || "Skieur",
      plv: att.plv || 1,
      online: !!online,
      state: online ? (att.state || "menu") : "offline",
      room: online ? (att.room || "") : "",
      map: Number(att.map) || 0
    });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === excludeWs) continue;
      const other = sock.deserializeAttachment();
      if (!other || other.kind !== "social" || other.closed || !other.uid || other.uid === att.uid) continue;
      if (Array.isArray(other.friends) && other.friends.includes(att.uid)) {
        try { sock.send(payload); } catch (_) {}
      }
    }
  }

  sendPresenceList(ws, friends) {
    const wanted = new Set(Array.isArray(friends) ? friends : []);
    const list = [];
    if (wanted.size > 0) {
      for (const sock of this.ctx.getWebSockets()) {
        if (sock === ws) continue;
        const other = sock.deserializeAttachment();
        if (!other || other.kind !== "social" || other.closed || !other.uid) continue;
        if (wanted.has(other.uid)) {
          list.push({
            uid: other.uid,
            name: other.name || "Skieur",
            plv: other.plv || 1,
            online: true,
            state: other.state || "menu",
            room: other.room || "",
            map: Number(other.map) || 0
          });
        }
      }
    }
    try {
      ws.send(JSON.stringify({ t: "presence", list }));
    } catch (_) {}
  }

  async queueOffline(toUid, item) {
    if (!this.ctx.storage || typeof this.ctx.storage.get !== "function") return;
    const key = `inbox:${toUid}`;
    try {
      const prev = (await this.ctx.storage.get(key)) || [];
      const arr = Array.isArray(prev) ? prev : [];
      arr.push(item);
      if (arr.length > 30) arr.splice(0, arr.length - 30);
      await this.ctx.storage.put(key, arr);
    } catch (_) {}
  }

  async flushOffline(ws, uid) {
    if (!this.ctx.storage || typeof this.ctx.storage.get !== "function") return;
    const key = `inbox:${uid}`;
    try {
      const items = await this.ctx.storage.get(key);
      if (Array.isArray(items) && items.length > 0) {
        for (const it of items) {
          try { ws.send(JSON.stringify(it)); } catch (_) {}
        }
        await this.ctx.storage.delete(key);
      }
    } catch (_) {}
  }

  normFriendList(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const x of raw) {
      const c = normCode(x);
      if (c.length >= 4 && !seen.has(c)) {
        seen.add(c);
        out.push(c);
        if (out.length >= 50) break;
      }
    }
    return out;
  }

  async handleSocialMessage(ws, att, m) {
    if (m.t === "auth") {
      const uid = normCode(m.uid);
      if (uid.length < 4 || uid.length > 12) return;
      const name = await this.guardName(uid, m.name);
      const plv = Math.max(1, Math.min(999, Number(m.plv) | 0 || 1));
      const pts = Math.max(0, Math.min(999999999, Math.floor(Number(m.pts) || 0)));
      const state = m.state === "play" ? "play" : "menu";
      const room = normCode(m.room);
      const map = Math.max(0, Math.min(10, Number(m.map) | 0));
      const friends = this.normFriendList(m.friends).filter((x) => x !== uid);

      // Close older socket for same uid if reconnecting
      const prevSock = this.findSocialSocket(uid, ws);
      if (prevSock) {
        try {
          const prevAtt = prevSock.deserializeAttachment();
          if (prevAtt) prevSock.serializeAttachment({ ...prevAtt, closed: true });
          prevSock.close(1000, "replaced");
        } catch (_) {}
      }

      const nextAtt = { kind: "social", uid, name, plv, pts, state, room, map, friends, closed: false };
      ws.serializeAttachment(nextAtt);
      this.sendPresenceList(ws, friends);
      this.notifyFriendsOf(nextAtt, true, ws);
      await this.flushOffline(ws, uid);
      const { changed, map: lbMap } = await this.upsertLeaderboard(uid, name, pts, plv);
      this.sendLeaderboardTo(ws, lbMap);
      if (changed || lbMap.has(uid)) this.broadcastLeaderboard(lbMap, ws);
      return;
    }

    if (!att.uid) return;

    if (m.t === "status") {
      const rawPts = m.pts !== undefined ? Math.floor(Number(m.pts) || 0) : (att.pts || 0);
      const guardedName = m.name ? await this.guardName(att.uid, m.name) : att.name;
      const nextAtt = {
        ...att,
        name: guardedName,
        plv: m.plv !== undefined ? Math.max(1, Math.min(999, Number(m.plv) | 0 || 1)) : att.plv,
        pts: Math.max(0, Math.min(999999999, rawPts)),
        state: m.state === "play" ? "play" : "menu",
        room: m.room !== undefined ? normCode(m.room) : att.room,
        map: m.map !== undefined ? Math.max(0, Math.min(10, Number(m.map) | 0)) : att.map
      };
      ws.serializeAttachment(nextAtt);
      this.notifyFriendsOf(nextAtt, true, ws);
      const { changed, map: lbMap } = await this.upsertLeaderboard(nextAtt.uid, nextAtt.name, nextAtt.pts, nextAtt.plv);
      if (changed) {
        this.sendLeaderboardTo(ws, lbMap);
        this.broadcastLeaderboard(lbMap, ws);
      }
    } else if (m.t === "lb_get") {
      const lbMap = await this.loadLeaderboard();
      this.sendLeaderboardTo(ws, lbMap);
    } else if (m.t === "friends_sync") {
      const friends = this.normFriendList(m.friends).filter((x) => x !== att.uid);
      const nextAtt = { ...att, friends };
      ws.serializeAttachment(nextAtt);
      this.sendPresenceList(ws, friends);
    } else if (m.t === "lookup") {
      const rawQ = String(m.query || "").trim();
      const qCode = normCode(rawQ);
      const qLow = rawQ.toLowerCase();
      const results = [];
      if (rawQ.length >= 2) {
        for (const sock of this.ctx.getWebSockets()) {
          if (sock === ws) continue;
          const other = sock.deserializeAttachment();
          if (!other || other.kind !== "social" || other.closed || !other.uid || other.uid === att.uid) continue;
          const matchCode = qCode.length >= 4 && other.uid === qCode;
          const matchName = qLow.length >= 2 && (other.name || "").toLowerCase().includes(qLow);
          if (matchCode || matchName) {
            results.push({
              uid: other.uid,
              name: other.name || "Skieur",
              plv: other.plv || 1,
              online: true,
              state: other.state || "menu"
            });
            if (results.length >= 8) break;
          }
        }
      }
      try {
        ws.send(JSON.stringify({ t: "lookup_res", query: rawQ, results }));
      } catch (_) {}
    } else if (m.t === "friend_req") {
      const to = normCode(m.to);
      if (to.length < 4 || to === att.uid) return;
      const msg = { t: "friend_req", from: att.uid, name: att.name, plv: att.plv, ts: Date.now() };
      const target = this.findSocialSocket(to, ws);
      if (target) {
        try { target.send(JSON.stringify(msg)); } catch (_) {}
      } else {
        await this.queueOffline(to, msg);
      }
      try {
        ws.send(JSON.stringify({ t: "friend_req_ack", to, online: Boolean(target) }));
      } catch (_) {}
    } else if (m.t === "friend_acc") {
      const to = normCode(m.to);
      if (to.length < 4 || to === att.uid) return;
      const friends = att.friends.includes(to) ? att.friends : [...att.friends, to].slice(0, 50);
      const nextAtt = { ...att, friends };
      ws.serializeAttachment(nextAtt);
      const msg = {
        t: "friend_acc",
        from: att.uid,
        name: att.name,
        plv: att.plv,
        state: att.state,
        room: att.room,
        map: att.map,
        ts: Date.now()
      };
      const target = this.findSocialSocket(to, ws);
      if (target) {
        try { target.send(JSON.stringify(msg)); } catch (_) {}
        const tAtt = target.deserializeAttachment();
        if (tAtt && !tAtt.closed) {
          try {
            ws.send(JSON.stringify({
              t: "friend_status",
              uid: tAtt.uid,
              name: tAtt.name || "Skieur",
              plv: tAtt.plv || 1,
              online: true,
              state: tAtt.state || "menu",
              room: tAtt.room || "",
              map: Number(tAtt.map) || 0
            }));
          } catch (_) {}
        }
      } else {
        await this.queueOffline(to, msg);
      }
    } else if (m.t === "dm") {
      const to = normCode(m.to);
      const txt = cleanChatText(m.txt);
      if (to.length < 4 || to === att.uid || !txt) return;
      const ts = Date.now();
      const msg = { t: "dm", from: att.uid, name: att.name, plv: att.plv, txt, ts };
      const target = this.findSocialSocket(to, ws);
      if (target) {
        try { target.send(JSON.stringify(msg)); } catch (_) {}
      } else {
        await this.queueOffline(to, msg);
      }
      try {
        ws.send(JSON.stringify({ t: "dm_ack", to, delivered: Boolean(target), ts }));
      } catch (_) {}
    } else if (m.t === "invite") {
      const to = normCode(m.to);
      const room = normCode(m.room);
      if (to.length < 4 || to === att.uid || room.length < 3) return;
      const target = this.findSocialSocket(to, ws);
      if (target) {
        try {
          target.send(JSON.stringify({
            t: "invite",
            from: att.uid,
            name: att.name,
            plv: att.plv,
            room,
            map: Math.max(0, Math.min(10, Number(m.map) | 0)),
            ts: Date.now()
          }));
        } catch (_) {}
      }
      try {
        ws.send(JSON.stringify({ t: "invite_ack", to, sent: Boolean(target) }));
      } catch (_) {}
    }
  }

  notifyLeave(ws) {
    let att;
    try {
      att = ws.deserializeAttachment();
    } catch (_) {
      return;
    }
    if (!att || att.closed) return;
    try {
      ws.serializeAttachment({ ...att, closed: true });
    } catch (_) {}

    if (att.kind === "social") {
      if (att.uid && !this.findSocialSocket(att.uid, ws)) {
        this.notifyFriendsOf(att, false, ws);
        if (this._lbMap && this._lbMap.has(att.uid)) {
          this.broadcastLeaderboard(this._lbMap, ws);
        }
      }
      return;
    }
    if (att.id && att.joined) {
      this.broadcast(ws, JSON.stringify({ t: "bye", id: att.id }));
    }
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > MAX_MSG_BYTES) return;

    let m;
    try {
      m = JSON.parse(message);
    } catch (_) {
      return;
    }
    if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.t !== "string") return;

    const att = ws.deserializeAttachment();
    if (!att || att.closed) return;

    if (m.t === "ping") {
      try {
        ws.send('{"t":"pong"}');
      } catch (_) {}
      return;
    }

    if (att.kind === "social") {
      await this.handleSocialMessage(ws, att, m);
      return;
    }

    if (!att.id) return;
    const fromId = att.id;

    if (m.t === "h") {
      const name = cleanName(m.name);
      const meta = m.meta && typeof m.meta === "object" && !Array.isArray(m.meta) ? m.meta : {};
      ws.serializeAttachment({ id: fromId, name, meta, joined: true, closed: false });
      this.broadcast(ws, JSON.stringify({ t: "h", id: fromId, name, meta }));
    } else if (m.t === "s") {
      if (!Array.isArray(m.d) || m.d.length > 32) return;
      this.broadcast(ws, JSON.stringify({ t: "s", id: fromId, d: m.d }));
    } else if (m.t === "chat") {
      const txt = cleanChatText(m.txt);
      if (!txt) return;
      this.broadcast(ws, JSON.stringify({
        t: "chat",
        id: fromId,
        name: att.name || "Skieur",
        txt,
        ts: Date.now()
      }));
    } else if (m.t === "v") {
      if (typeof m.a !== "string" || m.a.length === 0 || m.a.length > 4096) return;
      const r = (m.r === 8000 || m.r === 12000 || m.r === 16000) ? m.r : 12000;
      this.broadcast(ws, JSON.stringify({ t: "v", id: fromId, r, a: m.a }));
    } else if (m.t === "bye") {
      this.notifyLeave(ws);
      try {
        ws.close(1000, "leave");
      } catch (_) {}
    } else {
      this.broadcast(ws, JSON.stringify({ ...m, id: fromId }));
    }
  }

  async webSocketClose(ws, code, reason) {
    this.notifyLeave(ws);
    const validCode = code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000;
    try {
      ws.close(validCode, reason || "");
    } catch (_) {}
  }

  async webSocketError(ws) {
    this.notifyLeave(ws);
    try {
      ws.close(1011, "error");
    } catch (_) {}
  }
}
