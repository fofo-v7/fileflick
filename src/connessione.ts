const PEZZO = 64 * 1024;
const BLOCCO = 1024 * 1024;

type Eventi = {
  stato: (s: string) => void;
  testo: (t: string) => void;
  file: (nome: string, url: string) => void;
  avanzamento: (percento: number | null) => void;
};

export function connetti(stanza: string, su: Eventi) {
  const id = sessionStorage.getItem("id") ?? crypto.randomUUID();
  sessionStorage.setItem("id", id);
  const protocollo = location.protocol === "https:" ? "wss" : "ws";
  const indirizzo = `${protocollo}://${location.host}/ws/${stanza}?id=${id}`;
  let ws: WebSocket;
  let pc: RTCPeerConnection | undefined;
  let canale: RTCDataChannel | undefined;
  let coda = Promise.resolve();
  let chiuso = false;
  let attesa: number | undefined;
  let riavvio: number | undefined;
  let arrivo: { id: string; nome: string; dimensione: number; ricevuti: number } | null = null;

  const scrittore = new Worker(new URL("./scrivi.ts", import.meta.url), { type: "module" });
  scrittore.postMessage({ tipo: "pulisci" });
  scrittore.onmessage = (e) => {
    if (e.data.errore) return alert("Impossibile salvare il file: controlla lo spazio libero.");
    su.file(e.data.nome, URL.createObjectURL(e.data.file));
  };

  const segnala = (dati: object) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(dati)); };
  const tieniAcceso = () => navigator.wakeLock?.request("screen").catch(() => undefined);

  function chiudiPeer() {
    clearTimeout(riavvio);
    if (canale) canale.onclose = null;
    if (pc) pc.onconnectionstatechange = null;
    pc?.close();
    pc = undefined;
    canale = undefined;
    arrivo = null;
    su.avanzamento(null);
  }

  function programmaRiavvio() {
    clearTimeout(riavvio);
    riavvio = window.setTimeout(riparti, 1500);
  }

  function riparti() {
    chiudiPeer();
    su.stato("Mi sto ricollegando...");
    const vecchio = ws;
    apri();
    vecchio.close();
  }

  function apri() {
    clearTimeout(attesa);
    if (chiuso) return;
    const s = new WebSocket(indirizzo);
    ws = s;
    s.onopen = () => { if (canale?.readyState !== "open") su.stato("In attesa dell'altro dispositivo"); };
    s.onmessage = (e) => {
      if (s !== ws || e.data === "pong") return;
      coda = coda.then(() => gestisci(JSON.parse(e.data))).catch(console.error);
    };
    s.onclose = (e) => {
      if (s !== ws || chiuso) return;
      if (e.code === 4000) { chiudiPeer(); return su.stato("Aperto in un'altra scheda: ricarica"); }
      if (canale?.readyState !== "open") su.stato("Mi sto ricollegando (rete assente o stanza piena)...");
      attesa = window.setTimeout(apri, 3000);
    };
  }

  function nuovoPeer() {
    chiudiPeer();
    const p = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    p.onicecandidate = (e) => e.candidate && segnala({ tipo: "ice", ice: e.candidate });
    p.ondatachannel = (e) => usaCanale(e.channel);
    p.onconnectionstatechange = () => { if (p.connectionState === "failed") programmaRiavvio(); };
    pc = p;
    return p;
  }

  function usaCanale(c: RTCDataChannel) {
    canale = c;
    c.binaryType = "arraybuffer";
    c.onopen = () => su.stato("Collegato");
    c.onclose = () => { su.stato("Scollegato"); su.avanzamento(null); programmaRiavvio(); };
    c.onmessage = (e) => ricevi(e.data);
  }

  function ricevi(dati: string | ArrayBuffer) {
    if (typeof dati !== "string") {
      if (!arrivo) return;
      arrivo.ricevuti += dati.byteLength;
      su.avanzamento(Math.round((arrivo.ricevuti / arrivo.dimensione) * 100));
      scrittore.postMessage({ tipo: "pezzo", dati }, [dati]);
      return;
    }
    const m = JSON.parse(dati);
    if (m.tipo === "testo") su.testo(m.testo);
    if (m.tipo === "inizio") {
      arrivo = { id: `${Date.now()}-${crypto.randomUUID()}`, nome: m.nome, dimensione: m.dimensione, ricevuti: 0 };
      scrittore.postMessage({ tipo: "inizio", id: arrivo.id });
      tieniAcceso();
    }
    if (m.tipo === "fine" && arrivo) {
      scrittore.postMessage({ ...arrivo, tipo: "fine" });
      arrivo = null;
      su.avanzamento(null);
    }
  }

  function aspettaSpazio(c: RTCDataChannel) {
    return new Promise<void>((fatto) => {
      const continua = () => {
        c.removeEventListener("bufferedamountlow", continua);
        c.removeEventListener("close", continua);
        fatto();
      };
      c.addEventListener("bufferedamountlow", continua);
      c.addEventListener("close", continua);
    });
  }

  async function inviaFile(file: File) {
    const c = canale;
    if (c?.readyState !== "open") return alert("Prima collega l'altro dispositivo.");
    if (file.size === 0) return alert("Il file è vuoto.");
    const blocca = await tieniAcceso();
    c.bufferedAmountLowThreshold = 1_000_000;
    c.send(JSON.stringify({ tipo: "inizio", nome: file.name, dimensione: file.size }));
    for (let i = 0; i < file.size; i += BLOCCO) {
      const blocco = await file.slice(i, i + BLOCCO).arrayBuffer();
      for (let j = 0; j < blocco.byteLength; j += PEZZO) {
        if (c.bufferedAmount > 4_000_000) await aspettaSpazio(c);
        if (c.readyState !== "open") return;
        c.send(blocco.slice(j, j + PEZZO));
      }
      su.avanzamento(Math.round(((i + blocco.byteLength) / file.size) * 100));
    }
    c.send(JSON.stringify({ tipo: "fine" }));
    su.avanzamento(null);
    blocca?.release();
  }

  async function gestisci(m: any) {
    if (m.tipo === "entrato") {
      const p = nuovoPeer();
      usaCanale(p.createDataChannel("dati"));
      await p.setLocalDescription(await p.createOffer());
      segnala({ tipo: "offerta", sdp: p.localDescription });
    } else if (m.tipo === "offerta") {
      const p = nuovoPeer();
      await p.setRemoteDescription(m.sdp);
      await p.setLocalDescription(await p.createAnswer());
      segnala({ tipo: "risposta", sdp: p.localDescription });
    } else if (m.tipo === "risposta") {
      await pc?.setRemoteDescription(m.sdp);
    } else if (m.tipo === "ice") {
      await pc?.addIceCandidate(m.ice);
    }
  }

  const controlla = () => {
    if (document.visibilityState === "visible" && canale?.readyState !== "open") riparti();
  };
  document.addEventListener("visibilitychange", controlla);
  window.addEventListener("online", controlla);
  const battito = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("ping"); }, 25_000);
  apri();

  return {
    invia: (testo: string) => {
      if (canale?.readyState !== "open") return false;
      canale.send(JSON.stringify({ tipo: "testo", testo }));
      return true;
    },
    inviaFile,
    chiudi: () => {
      chiuso = true;
      clearInterval(battito);
      clearTimeout(attesa);
      document.removeEventListener("visibilitychange", controlla);
      window.removeEventListener("online", controlla);
      chiudiPeer();
      scrittore.terminate();
      ws.close();
    }
  };
}
