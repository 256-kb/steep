import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 8;
const MAX_MSG_BYTES = 8192;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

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
    const match = url.pathname.match(/^\/(?:room|ws)\/([^/]+)\/?$/i);
    const queryCode = url.searchParams.get("room") || url.searchParams.get("s");

    if (!match && !queryCode) {
      if (url.pathname === "/" || url.pathname === "/health") {
        return jsonResponse({
          ok: true,
          service: "poudreuse-relay",
          protocol: "wss",
          usage: "wss://<host>/room/<CODE>"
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
    if (
      typeof WebSocketRequestResponsePair !== "undefined" &&
      typeof this.ctx.setWebSocketAutoResponse === "function"
    ) {
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}')
      );
    }
  }

  async fetch(request) {
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", {
        status: 426,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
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

  notifyLeave(ws) {
    let att;
    try {
      att = ws.deserializeAttachment();
    } catch (_) {
      return;
    }
    if (!att || !att.id || att.closed) return;
    try {
      ws.serializeAttachment({ ...att, closed: true });
    } catch (_) {}
    if (att.joined) {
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
    if (!att || !att.id || att.closed) return;
    const fromId = att.id;

    if (m.t === "ping") {
      try {
        ws.send('{"t":"pong"}');
      } catch (_) {}
      return;
    }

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
