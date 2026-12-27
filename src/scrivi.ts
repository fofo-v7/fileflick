let disco: any;
let posizione = 0;
let coda = Promise.resolve();

async function gestisci(m: any) {
  const radice: any = await navigator.storage.getDirectory();
  if (m.tipo === "pulisci") {
    for await (const nome of radice.keys()) {
      if (Date.now() - parseInt(nome) > 86_400_000) await radice.removeEntry(nome).catch(() => {});
    }
  }
  if (m.tipo === "inizio") {
    disco?.close();
    const voce = await radice.getFileHandle(m.id, { create: true });
    disco = await voce.createSyncAccessHandle();
    posizione = 0;
  }
  if (m.tipo === "pezzo" && disco) {
    const scritti = disco.write(m.dati, { at: posizione });
    if (scritti !== m.dati.byteLength) throw new Error("Spazio esaurito");
    posizione += scritti;
  }
  if (m.tipo === "fine" && disco) {
    disco.flush();
    disco.close();
    disco = undefined;
    const voce = await radice.getFileHandle(m.id);
    if (posizione === m.dimensione) self.postMessage({ nome: m.nome, file: await voce.getFile() });
  }
}

self.onmessage = (e) => {
  coda = coda.then(() => gestisci(e.data)).catch(() => self.postMessage({ errore: true }));
};
