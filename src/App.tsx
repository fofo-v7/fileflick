import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { connetti } from "./connessione";

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const nuovoCodice = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALFABETO[b % 32]).join("");

let stanza = location.hash.slice(1).toUpperCase();
if (!/^[A-Z0-9]{6}$/.test(stanza)) stanza = nuovoCodice();
location.hash = stanza;

export default function App() {
  const [stato, setStato] = useState("Connessione...");
  const [messaggi, setMessaggi] = useState<{ mio: boolean; testo: string }[]>([]);
  const [files, setFiles] = useState<{ nome: string; url: string }[]>([]);
  const [percento, setPercento] = useState<number | null>(null);
  const [testo, setTesto] = useState("");
  const [altro, setAltro] = useState("");
  const [qr, setQr] = useState("");
  const [copiato, setCopiato] = useState(false);
  const conn = useRef<ReturnType<typeof connetti> | null>(null);
  const collegato = stato === "Collegato";

  useEffect(() => {
    QRCode.toDataURL(location.href, { width: 480, margin: 1 }).then(setQr);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      conn.current = connetti(stanza, {
        stato: setStato,
        testo: (t) => setMessaggi((r) => [...r, { mio: false, testo: t }]),
        file: (nome, url) => setFiles((r) => [...r, { nome, url }]),
        avanzamento: setPercento
      });
    });
    return () => { clearTimeout(timer); conn.current?.chiudi(); };
  }, []);

  const invia = (file?: File) => {
    if (file && percento === null) conn.current?.inviaFile(file);
  };

  return (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); invia(e.dataTransfer.files[0]); }}
    >
      <h1>FileFlick</h1>
      <p className={collegato ? "stato ok" : "stato"} role="status">{stato}</p>

      {!collegato && (
        <div className="qr">
          {qr && <img src={qr} alt="QR code per collegare il telefono" />}
          <p>Inquadra il QR, oppure scrivi questo codice sull'altro dispositivo</p>
          <p className="codice">{stanza}</p>
          <button onClick={() => navigator.clipboard.writeText(location.href).then(() => setCopiato(true))}>
            {copiato ? "Link copiato" : "Copia link"}
          </button>
          <form className="riga" onSubmit={(e) => {
            e.preventDefault();
            if (altro.length === 6) { location.hash = altro; location.reload(); }
          }}>
            <input value={altro} maxLength={6} placeholder="Hai un codice?" aria-label="Codice dell'altro dispositivo"
              onChange={(e) => setAltro(e.target.value.toUpperCase().trim())} />
            <button>Collega</button>
          </form>
        </div>
      )}

      {collegato && (
        <label className={percento !== null ? "foglio parte" : "foglio"}>
          <strong>{percento !== null ? `${percento}%` : "Lancia un file"}</strong>
          <span>{percento !== null ? "Trasferimento in corso" : "Trascinalo qui o tocca per sceglierlo"}</span>
          <input type="file" disabled={percento !== null}
            onChange={(e) => { invia(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {percento !== null && <progress value={percento} max={100} />}

      <ul>
        {files.map((f) => (
          <li key={f.url}><a href={f.url} download={f.nome}>Scarica {f.nome}</a></li>
        ))}
      </ul>

      <div className="chat">
        {messaggi.map((m, i) => (
          <p key={i} className={m.mio ? "mio" : ""} ref={i === messaggi.length - 1 ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}>
            {m.testo}
          </p>
        ))}
      </div>

      {collegato && (
        <form className="riga" onSubmit={(e) => {
          e.preventDefault();
          if (testo.trim() && conn.current?.invia(testo)) {
            setMessaggi((r) => [...r, { mio: true, testo }]);
            setTesto("");
          }
        }}>
          <input value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Scrivi un messaggio" aria-label="Messaggio" />
          <button>Invia</button>
        </form>
      )}
    </main>
  );
}
