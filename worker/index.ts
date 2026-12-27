import { DurableObject } from "cloudflare:workers";

interface Env { ROOMS: DurableObjectNamespace<Room>; ASSETS: Fetcher; }

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request) {
    const id = new URL(request.url).searchParams.get("id")?.slice(0, 36) || "anonimo";
    this.ctx.getWebSockets(id).forEach((ws) => ws.close(4000, "sostituito"));
    const presenti = this.aperti().filter((ws) => {
      if (this.ctx.getTags(ws).includes(id)) return false;
      const ultimo = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? ws.deserializeAttachment() ?? 0;
      if (Date.now() - ultimo > 90_000) { ws.close(4001, "inattivo"); return false; }
      return true;
    });
    if (presenti.length >= 2) return new Response("Stanza piena", { status: 409 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [id]);
    server.serializeAttachment(Date.now());
    presenti[0]?.send(JSON.stringify({ tipo: "entrato" }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(mittente: WebSocket, messaggio: string | ArrayBuffer) {
    if (typeof messaggio !== "string" || messaggio.length > 20000) return;
    this.aperti().filter((ws) => ws !== mittente).forEach((ws) => ws.send(messaggio));
  }

  private aperti() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const stanza = new URL(request.url).pathname.match(/^\/ws\/([A-Z0-9]{6})$/)?.[1];
    if (stanza && request.headers.get("Upgrade") === "websocket") {
      return env.ROOMS.get(env.ROOMS.idFromName(stanza)).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};
