# FileFlick

**Scan. Flick. Done.** Passa file e messaggi tra due dispositivi dal browser, senza account e senza installare nulla.

**Demo:** https://fileflick.senatur007.workers.dev/

## Funzioni
- Collegamento con QR code, link o codice di 6 caratteri
- File nei due sensi, scritti su disco durante la ricezione (OPFS)
- Chat tra i due dispositivi
- Riconnessione automatica

## Come funziona
```mermaid
sequenceDiagram
  participant A as Dispositivo A
  participant S as Cloudflare Worker
  participant B as Dispositivo B
  A->>S: entra nella stanza
  B->>S: entra nella stanza
  A->>S: offerta e candidati ICE
  S->>B: inoltra
  B->>S: risposta e candidati ICE
  S->>A: inoltra
  A->>B: file e messaggi (WebRTC, cifrati)
```
Il server serve solo a far incontrare i dispositivi: file e messaggi non ci passano.

## Scelte tecniche
- React, TypeScript e Vite
- Cloudflare Workers e Durable Objects per il signaling
- Controllo del flusso con `bufferedAmount`
- Web Worker per la scrittura dei file

## Limiti
- Senza server TURN, su alcune reti il collegamento può fallire
- Un trasferimento interrotto va ricominciato
- La dimensione massima dipende dallo spazio libero

## Avvio in locale
    npm install
    npm run build
    npx wrangler dev   # primo terminale
    npm run dev        # secondo terminale
