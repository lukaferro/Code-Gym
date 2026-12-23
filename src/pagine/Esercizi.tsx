import { useEffect, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import { esercizi } from '../esercizi'
import type { Esercizio } from '../esercizi'
import { risultatiTempoScaduto } from '../runner'
import type { RispostaTest, RisultatoTest } from '../runner'
import { useTemaScuro } from '../tema'
import { inviaTentativo } from '../tentativi'
import type { Tentativo } from '../tipi'
import {
  promptCosaNonVa,
  promptIndizio,
  promptLezione,
  promptTutorBase,
  promptTutorEsercizio,
} from '../tutor'
import type { LivelloIndizio, Messaggio } from '../tutor'
import { linkMdn } from '../docs'
import { TestoAi } from '../TestoAi'
import { eliminaChat, inviaChat, scaricaChat, ultimiMessaggi } from '../chat'
import { promptGeneraEsercizio, estraiEsercizio } from '../generaEsercizio'
import { inviaAi as inviaAiAllaApi } from '../ai'
import { useContestoApp } from '../useContestoApp'

const LIMITE_MS = 3000

// performance.now() è impuro (cambia a ogni chiamata) e il linter di React lo
// vieta dentro il componente: qui è lecito, misura il tempo di un click.
function adesso(): number {
  return performance.now()
}

// Come mostriamo un valore sul serio: undefined e null devono leggersi, non sparire.
function mostra(valore: unknown): string {
  try {
    const json = JSON.stringify(valore)
    return json === undefined ? String(valore) : json
  } catch {
    return String(valore)
  }
}

// La pagina degli esercizi: scelta di materia ed esercizio, editor Monaco,
// risultati dei test, indizi, lezione e la chat legata all'esercizio.
export function Esercizi() {
  const { password, materieVisibili, materiaScelta, cambiaMateria, materiaCorrente } =
    useContestoApp()
  const scuro = useTemaScuro()

  // stato dell'esercizio
  const [indice, setIndice] = useState(0)
  const eserciziMateria = esercizi.filter((singolo) => singolo.materia === materiaScelta)
  // Con una materia senza esercizi questa è undefined: la pagina mostra un avviso.
  // Se c'è un esercizio generato, usa quello invece di quello dalla lista.
  const [esercizioGenerato, setEsercizioGenerato] = useState<Esercizio | null>(null)
  const esercizio: Esercizio | undefined = esercizioGenerato ?? eserciziMateria[indice]
  // Chiave della chat salvata: materia + esercizio (vuoto = materia senza esercizi).
  const chiaveChat = `${materiaScelta}:${esercizio?.id ?? ''}`
  const [codice, setCodice] = useState(esercizio?.codiceIniziale ?? '')
  const [risultati, setRisultati] = useState<RisultatoTest[]>([])
  const [righeLog, setRigheLog] = useState<string[]>([])
  const [logTroncato, setLogTroncato] = useState(false)
  const [inCorso, setInCorso] = useState(false)
  const [salvataggio, setSalvataggio] = useState('')

  // Il tempo parte dal primo tasto premuto e si azzera a ogni esecuzione:
  // così la somma delle durate è il tempo vero passato sull'esercizio.
  const ultimaAzione = useRef(0)
  // Durata dell'ultima esecuzione: se la Consegna arriva subito dopo una Prova,
  // il tempo del codice è quello, non zero.
  const ultimaDurata = useRef(0)
  // Chiavi degli ultimi invii: una Prova o una Consegna con lo stesso codice
  // non aggiungono informazione.
  const ultimoInvio = useRef('')
  const ultimaConsegna = useRef('')

  // aiuti sull'esercizio: un solo riquadro, mostra l'ultima risposta arrivata
  const [livelloIndizi, setLivelloIndizi] = useState(0)
  const [aiuto, setAiuto] = useState<{ titolo: string; testo: string } | null>(null)
  const [aiutoLoading, setAiutoLoading] = useState(false)
  const [aiutoErrore, setAiutoErrore] = useState('')

  // lezione: blocco a parte, resta a schermo ma si può chiudere
  const [lezione, setLezione] = useState('')
  const [lezioneAperta, setLezioneAperta] = useState(true)
  const [lezioneLoading, setLezioneLoading] = useState(false)
  const [lezioneErrore, setLezioneErrore] = useState('')
  const [lezioni, setLezioni] = useState(0)

  // chat contestuale: la conversazione intera resta a schermo, così l'insegnante
  // ricorda cosa vi siete detti (all'IA ne mando solo gli ultimi messaggi).
  // La chat è legata all'esercizio e si ritrova quando ci torni.
  const [tutorDomanda, setTutorDomanda] = useState('')
  const [messaggiTutor, setMessaggiTutor] = useState<Messaggio[]>([])
  const [tutorLoading, setTutorLoading] = useState(false)
  const [tutorErrore, setTutorErrore] = useState('')
  const [problemaChat, setProblemaChat] = useState('')
  // Chat già caricata/cancellata: evita di rileggerla a ogni cambio password.
  const chatCaricataPer = useRef('')
  // Chiave della chat che è a schermo ora: una risposta arrivata dopo un cambio
  // di esercizio non deve finire nella chat sbagliata.
  const chiaveChatCorrente = useRef('')

  // ultimo prompt mandato: serve al pulsante "Copia prompt"
  const [ultimoPrompt, setUltimoPrompt] = useState('')
  const [copiato, setCopiato] = useState(false)

  const [generandoEsercizio, setGenerandoEsercizio] = useState(false)
  const [erroreGenerazione, setErroreGenerazione] = useState('')

  function azzeraAiuti(): void {
    setLivelloIndizi(0)
    setAiuto(null)
    setAiutoErrore('')
    setLezione('')
    setLezioneErrore('')
    setLezioni(0)
    setMessaggiTutor([])
    setTutorErrore('')
    setProblemaChat('')
    setUltimoPrompt('')
    setCopiato(false)
    ultimaAzione.current = 0
    ultimaDurata.current = 0
    ultimoInvio.current = ''
    ultimaConsegna.current = ''
  }

  // Cambiare materia dal menu: la parte condivisa (stato e localStorage) la fa
  // cambiaMateria del contesto; qui si azzera lo stato della pagina. Il test di
  // livello si ricarica da solo quando si torna sulla sua pagina.
  function scegliMateria(nuovaMateria: string): void {
    cambiaMateria(nuovaMateria)
    // L'indice è una posizione nella lista della materia: riparte da zero.
    setIndice(0)
    const primo = esercizi.find((singolo) => singolo.materia === nuovaMateria)
    setCodice(primo?.codiceIniziale ?? '')
    setRisultati([])
    setRigheLog([])
    setLogTroncato(false)
    setSalvataggio('')
    azzeraAiuti()
    chiaveChatCorrente.current = `${nuovaMateria}:${primo?.id ?? ''}`
  }

  function cambiaEsercizio(nuovoIndice: number): void {
    setIndice(nuovoIndice)
    // l'editor non si svuota da solo: rimettiamo il codice iniziale del nuovo esercizio
    setCodice(eserciziMateria[nuovoIndice].codiceIniziale)
    setRisultati([])
    setRigheLog([])
    setLogTroncato(false)
    setSalvataggio('')
    azzeraAiuti()
    chiaveChatCorrente.current = `${materiaScelta}:${eserciziMateria[nuovoIndice].id}`
  }

  // Riprende la chat dell'esercizio quando lo apri, o quando ricarichi la pagina.
  useEffect(() => {
    if (!password) return
    const chiave = chiaveChat
    const materia = materiaScelta
    const esercizioId = esercizio?.id ?? ''
    chiaveChatCorrente.current = chiave
    // Già a schermo (o appena azzerata): non sovrascrivere la conversazione viva.
    if (chatCaricataPer.current === chiave) return

    let annullato = false
    void (async () => {
      try {
        const messaggi = await scaricaChat(materia, esercizioId, password)
        if (annullato) return
        chatCaricataPer.current = chiave
        setMessaggiTutor(messaggi)
        setProblemaChat('')
      } catch {
        if (!annullato) setProblemaChat('Chat non caricata: controlla la password o la rete.')
      }
    })()

    return () => {
      annullato = true
    }
  }, [chiaveChat, materiaScelta, esercizio, password])

  // Come inviaAi condiviso, ma registra anche l'ultimo prompt mandato: serve al
  // pulsante "Copia prompt per Gemini Pro".
  // registra = false per le chiamate di servizio: non devono sostituire il
  // prompt che poi copi per Gemini Pro.
  async function inviaAi(messaggi: Messaggio[], registra = true): Promise<string> {
    const testo = await inviaAiAllaApi(messaggi, password)
    if (registra) {
      // Tenuto per "Copia prompt": è il testo esatto che ha ricevuto l'IA.
      setUltimoPrompt(
        messaggi.map((messaggio) => `[${messaggio.role}]\n${messaggio.content}`).join('\n\n---\n\n')
      )
      setCopiato(false)
    }
    return testo
  }

  // Una domanda secca: indizi, lezione e "Cosa non va?" non hanno memoria.
  async function chiamaAi(sistema: string, utente: string, registra = true): Promise<string> {
    return inviaAi(
      [
        { role: 'system', content: sistema },
        { role: 'user', content: utente },
      ],
      registra
    )
  }

  async function copiaPrompt(): Promise<void> {
    try {
      await navigator.clipboard.writeText(ultimoPrompt)
      setCopiato(true)
    } catch {
      setCopiato(false)
    }
  }

  // Un indizio per volta: se la chiamata fallisce il livello non sale.
  async function chiediIndizio(): Promise<void> {
    if (!esercizio || livelloIndizi >= 3 || aiutoLoading) return
    const livello = (livelloIndizi + 1) as LivelloIndizio
    setAiutoLoading(true)
    setAiutoErrore('')

    try {
      const testo = await chiamaAi(
        promptIndizio(materiaCorrente, esercizio, codice, risultati, livello),
        "Dammi l'indizio."
      )
      setAiuto({ titolo: `Indizio ${livello} di 3`, testo })
      setLivelloIndizi(livello)
    } catch (err) {
      setAiutoErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setAiutoLoading(false)
    }
  }

  // La lezione non ha livelli: si chiede finché serve e ognuna conta.
  async function chiediLezione(): Promise<void> {
    if (!esercizio || lezioneLoading) return
    setLezioneLoading(true)
    setLezioneErrore('')

    try {
      setLezione(
        await chiamaAi(
          promptLezione(materiaCorrente, esercizio, codice, risultati),
          'Spiegami la teoria.'
        )
      )
      setLezioneAperta(true)
      setLezioni(lezioni + 1)
    } catch (err) {
      setLezioneErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setLezioneLoading(false)
    }
  }

  // Guarda il codice vero e i risultati veri: è il "perché non funziona".
  async function chiediCosaNonVa(): Promise<void> {
    if (!esercizio || aiutoLoading) return
    setAiutoLoading(true)
    setAiutoErrore('')

    try {
      const testo = await chiamaAi(
        promptCosaNonVa(materiaCorrente, esercizio, codice, risultati),
        "Cosa non va nel mio codice?"
      )
      setAiuto({ titolo: 'Cosa non va', testo })
    } catch (err) {
      setAiutoErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setAiutoLoading(false)
    }
  }

  // Genera un esercizio nuovo con l'IA e lo sostituisce a quello corrente
  async function generaEsercizio(): Promise<void> {
    if (generandoEsercizio) return
    setGenerandoEsercizio(true)
    setErroreGenerazione('')

    try {
      const risposta = await chiamaAi(
        promptGeneraEsercizio(materiaCorrente, 'facile', []),
        'Genera un esercizio nuovo.'
      )
      const nuovo = estraiEsercizio(risposta)
      if (!nuovo) {
        setErroreGenerazione('L\'IA non ha restituito un esercizio valido.')
        return
      }
      // Imposta la materia e la difficoltà
      nuovo.materia = materiaCorrente.id
      nuovo.difficolta = 'facile'
      setEsercizioGenerato(nuovo)
      // Azzera il codice e i risultati per il nuovo esercizio
      setCodice(nuovo.codiceIniziale)
      setRisultati([])
      setRigheLog([])
      setLogTroncato(false)
      azzeraAiuti()
    } catch (err) {
      setErroreGenerazione(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setGenerandoEsercizio(false)
    }
  }

  async function chiediTutor(): Promise<void> {
    const pulito = tutorDomanda.trim()
    if (!pulito || tutorLoading) return

    // Fisso materia ed esercizio di adesso: se cambi mentre aspetto, la risposta
    // che arriva non appartiene più a questa chat.
    const materia = materiaCorrente.id
    const esercizioId = esercizio?.id ?? ''
    const chiaveInvio = `${materia}:${esercizioId}`

    const nuovi: Messaggio[] = [...messaggiTutor, { role: 'user', content: pulito }]
    setMessaggiTutor(nuovi)
    setTutorDomanda('')
    setTutorLoading(true)
    setTutorErrore('')

    try {
      const sistema = esercizio
        ? promptTutorEsercizio(materiaCorrente, esercizio, codice, risultati)
        : promptTutorBase(materiaCorrente)
      const risposta = await inviaAi([
        { role: 'system', content: sistema },
        // Solo gli ultimi 8: abbastanza per ricordare, senza far crescere i token.
        ...nuovi.slice(-8),
      ])
      if (chiaveChatCorrente.current !== chiaveInvio) return

      const aggiornati: Messaggio[] = [...nuovi, { role: 'assistant', content: risposta }]
      setMessaggiTutor(aggiornati)
      void salvaChatEsercizio(materia, esercizioId, aggiornati)
    } catch (err) {
      if (chiaveChatCorrente.current !== chiaveInvio) return
      // La domanda non è andata: la rimettiamo nella casella, pronta da reinviare.
      setMessaggiTutor(messaggiTutor)
      setTutorDomanda(pulito)
      setTutorErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setTutorLoading(false)
    }
  }

  // Salva senza bloccare la pagina: se fallisce lo dice una riga, non un blocco.
  async function salvaChatEsercizio(
    materia: string,
    esercizioId: string,
    messaggi: Messaggio[]
  ): Promise<void> {
    try {
      await inviaChat({ materia, esercizioId, messaggi: ultimiMessaggi(messaggi) }, password)
      setProblemaChat('')
    } catch {
      setProblemaChat('Chat non salvata: controlla la password o la rete.')
    }
  }

  // Azzera cancella anche la riga nel database: la chat non ricompare al reload.
  async function azzeraChat(): Promise<void> {
    const materia = materiaCorrente.id
    const esercizioId = esercizio?.id ?? ''
    chatCaricataPer.current = `${materia}:${esercizioId}`
    setMessaggiTutor([])
    setTutorErrore('')

    try {
      await eliminaChat(materia, esercizioId, password)
      setProblemaChat('')
    } catch {
      setProblemaChat('Chat non cancellata dal database: controlla la password o la rete.')
    }
  }

  // Mette una riga di console.log dentro la funzione per vedere i valori veri dei
  // test. Non la aggiunge due volte e non tocca il resto del codice.
  function aggiungiEsempioConsole(): void {
    const conArgomenti = "console.log('argomenti:', ...arguments) // poi togli questa riga"
    const senzaArgomenti = "console.log('esempio attivo') // poi togli questa riga"
    // `arguments` esiste solo nelle funzioni dichiarate con `function`.
    const riga = /\bfunction\b/.test(codice) ? conArgomenti : senzaArgomenti
    if (codice.includes(riga)) return

    const graffa = codice.indexOf('{')
    const nuovo =
      graffa === -1
        ? `${riga}\n${codice}`
        : `${codice.slice(0, graffa + 1)}\n  ${riga}${codice.slice(graffa + 1)}`

    setCodice(nuovo)
    // Anche questa è un'azione sull'esercizio: il cronometro parte da qui.
    if (ultimaAzione.current === 0) ultimaAzione.current = adesso()
  }

  function esegui(deveSalvare: boolean): void {
    if (!esercizio) return
    const esercizioCorrente = esercizio
    setInCorso(true)
    setSalvataggio('')
    setRigheLog([])
    setLogTroncato(false)

    // Tempo dall'ultima azione: 0 significa "non ha ancora toccato l'editor".
    const inizio = adesso()
    let durataMs =
      ultimaAzione.current === 0 ? 0 : Math.max(0, Math.round(inizio - ultimaAzione.current))
    // Consegna subito dopo una Prova, senza tasti nuovi: il tempo è quello del
    // codice appena eseguito, non zero.
    if (durataMs === 0 && deveSalvare) durataMs = ultimaDurata.current
    ultimaAzione.current = 0
    ultimaDurata.current = durataMs

    // Una Prova o una Consegna con lo stesso codice non aggiungono informazione.
    const chiave = `${esercizioCorrente.id}\n${codice}`
    const ripetuta = !deveSalvare && ultimoInvio.current === chiave
    const consegnaRipetuta = deveSalvare && ultimaConsegna.current === chiave
    ultimoInvio.current = chiave
    if (deveSalvare) ultimaConsegna.current = chiave

    function finisci(risposta: RispostaTest): void {
      setRisultati(risposta.risultati)
      setRigheLog(risposta.log)
      setLogTroncato(risposta.troncato)
      chiudi()
      // La scelta viaggia come parametro: lo stato sarebbe ancora quello vecchio.
      if (consegnaRipetuta) {
        setSalvataggio('ripetuta')
      } else if (!ripetuta) {
        void salvaTentativo(
          esercizioCorrente,
          risposta.risultati,
          durataMs,
          livelloIndizi,
          lezioni,
          deveSalvare ? 'consegna' : 'prova'
        )
      }
    }

    const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' })

    // Se il worker non risponde entro il limite, lo terminiamo noi.
    const timer = setTimeout(() => {
      finisci({ risultati: risultatiTempoScaduto(esercizioCorrente), log: [], troncato: false })
    }, LIMITE_MS)

    // funzione unica per chiudere tutto senza dimenticare il timer
    function chiudi(): void {
      clearTimeout(timer)
      worker.terminate()
      setInCorso(false)
    }

    worker.onmessage = (evento: MessageEvent<RispostaTest>) => {
      finisci(evento.data)
    }

    worker.onerror = (evento: ErrorEvent) => {
      finisci({
        risultati: [
          {
            input: [],
            atteso: undefined,
            ottenuto: undefined,
            corretto: false,
            errore: evento.message || 'Errore nel worker',
          },
        ],
        log: [],
        troncato: false,
      })
    }

    worker.postMessage({ codice, esercizio: esercizioCorrente })
  }

  async function salvaTentativo(
    esercizioCorrente: Esercizio,
    risultati: RisultatoTest[],
    durataMs: number,
    indizi: number,
    lezioni: number,
    tipo: 'prova' | 'consegna'
  ): Promise<void> {
    const superati = risultati.filter((r) => r.corretto).length
    const tentativo: Tentativo = {
      esercizioId: esercizioCorrente.id,
      materia: esercizioCorrente.materia,
      tipo,
      esito: superati === risultati.length,
      superati,
      totale: risultati.length,
      durataMs,
      indizi,
      lezioni,
      errori: [...new Set(risultati.flatMap((r) => (r.errore ? [r.errore] : [])))].slice(0, 5),
      data: new Date().toISOString(),
    }

    try {
      await inviaTentativo(tentativo, password)
      if (tipo === 'consegna') setSalvataggio('ok')
    } catch (err) {
      // Una prova è dato di sottofondo: non riempiamo la pagina di errori.
      if (tipo === 'consegna') {
        setSalvataggio(err instanceof Error ? err.message : 'Salvataggio fallito')
      }
    }
  }

  const superati = risultati.filter((risultato) => risultato.corretto).length
  const falliti = risultati.filter((risultato) => !risultato.corretto)
  const primoErrore = risultati[0]?.errore
  const erroreUnico =
    risultati.length > 0 && primoErrore !== undefined && risultati.every((r) => r.errore === primoErrore)
      ? primoErrore
      : ''
  const nomeMateria = materiaCorrente.nome

  return (
    <>
      <section className="sezione">
        <select value={materiaScelta} onChange={(e) => scegliMateria(e.target.value)}>
          {materieVisibili.map((singola) => (
            <option key={singola.id} value={singola.id}>
              {singola.nome}
            </option>
          ))}
        </select>

        {esercizio ? (
          <>
            <select value={indice} onChange={(e) => cambiaEsercizio(Number(e.target.value))}>
              {eserciziMateria.map((singolo, posizione) => (
                <option key={singolo.id} value={posizione}>
                  {singolo.titolo} ({singolo.difficolta})
                </option>
              ))}
            </select>

            <div className="bottoni">
              <button onClick={() => void generaEsercizio()} disabled={generandoEsercizio}>
                {generandoEsercizio ? 'Genero...' : 'Genera esercizio nuovo'}
              </button>
            </div>

            {erroreGenerazione && <p className="errore">{erroreGenerazione}</p>}

            <h2>{esercizio.titolo}</h2>
            <p>
              Categoria: {esercizio.categoria} - Difficoltà: {esercizio.difficolta} -{' '}
              <a
                className="link-docs"
                href={linkMdn(esercizio.categoria)}
                target="_blank"
                rel="noreferrer"
              >
                Docs MDN (inglese)
              </a>
            </p>
            <p>{esercizio.testo}</p>

            <details className="test-esempi">
              <summary>Cosa verrà provato ({esercizio.test.length} casi)</summary>
              <ul>
                {esercizio.test.map((test, posizione) => (
                  <li key={posizione}>
                    <code>
                      {esercizio.nomeFunzione}({test.input.map(mostra).join(', ')})
                    </code>{' '}
                    deve dare <code>{mostra(test.atteso)}</code>
                  </li>
                ))}
              </ul>
            </details>

            <Editor
              height="320px"
              defaultLanguage="javascript"
              theme={scuro ? 'vs-dark' : 'light'}
              value={codice}
              onChange={(nuovo) => {
                // Il cronometro parte al primo tasto, non all'apertura della pagina.
                if (ultimaAzione.current === 0) ultimaAzione.current = adesso()
                setCodice(nuovo ?? '')
              }}
            />

            <div className="bottoni">
              <button onClick={() => esegui(false)} disabled={inCorso}>
                {inCorso ? 'In esecuzione...' : 'Prova'}
              </button>
              <button onClick={() => esegui(true)} disabled={inCorso}>
                {inCorso ? 'In esecuzione...' : 'Consegna'}
              </button>
            </div>
            <p className="nota">
              Prova salva una prova (non conta nelle statistiche). Consegna la salva come consegna,
              anche se i test non passano: è quella che racconta come stai andando.
            </p>

            <div className="bottoni">
              <button onClick={() => void chiediLezione()} disabled={lezioneLoading}>
                {lezioneLoading ? 'Attendo la lezione...' : 'Teoria'}
              </button>
              <button
                onClick={() => void chiediIndizio()}
                disabled={aiutoLoading || livelloIndizi >= 3}
              >
                {aiutoLoading
                  ? 'Attendo...'
                  : livelloIndizi >= 3
                    ? 'Nessun altro indizio'
                    : 'Aiutami'}
              </button>
              <button onClick={() => void chiediCosaNonVa()} disabled={aiutoLoading}>
                Cosa non va?
              </button>
            </div>
            <p className="nota">
              Indizi: {livelloIndizi} su 3 · Lezioni: {lezioni}
              {ultimoPrompt && (
                <>
                  {' · '}
                  <button className="link-bottone" onClick={() => void copiaPrompt()}>
                    {copiato ? 'Prompt copiato' : 'Copia prompt per Gemini Pro'}
                  </button>
                </>
              )}
            </p>

            {(lezione || aiuto) && (
              <div className="aiuto">
                {lezione && (
                  // open controllato: l'attributo nudo si riapre a ogni ridisegno
                  <details
                    open={lezioneAperta}
                    onToggle={(evento) => setLezioneAperta(evento.currentTarget.open)}
                  >
                    <summary>Teoria</summary>
                    <TestoAi testo={lezione} />
                  </details>
                )}
                {aiuto && (
                  <div className="indizio">
                    <strong>{aiuto.titolo}</strong>
                    <TestoAi testo={aiuto.testo} />
                  </div>
                )}
              </div>
            )}
            <p className="errore">{lezioneErrore}</p>
            <p className="errore">{aiutoErrore}</p>

            {risultati.length > 0 && (
              <div className="esiti">
                <p className={superati === risultati.length ? 'esito-ok' : 'esito-no'}>
                  {superati} su {risultati.length} test superati
                </p>

                {erroreUnico ? (
                  <p className="esito-no">Errore: {erroreUnico}</p>
                ) : (
                  falliti.length > 0 && (
                    <ul>
                      {falliti.map((risultato, posizione) => (
                        <li key={posizione} className="esito-no">
                          <code>
                            {esercizio.nomeFunzione}({risultato.input.map(mostra).join(', ')})
                          </code>{' '}
                          → ottenuto <code>{mostra(risultato.ottenuto)}</code>, atteso{' '}
                          <code>{mostra(risultato.atteso)}</code>
                          {risultato.errore && <span> · {risultato.errore}</span>}
                        </li>
                      ))}
                    </ul>
                  )
                )}

                <div>
                  <p className="nota">
                    Console
                    {righeLog.length > 0 &&
                      ` (${righeLog.length} righe${logTroncato ? ', troncata' : ''})`}
                  </p>
                  {righeLog.length > 0 ? (
                    <pre className="console">{righeLog.join('\n')}</pre>
                  ) : (
                    <div className="console-vuota">
                      <p className="nota">
                        Qui compare quello che stampi con <code>console.log</code>.
                      </p>
                      <button className="link-bottone" onClick={aggiungiEsempioConsole}>
                        Inserisci un console.log di esempio
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {salvataggio && (
              <p className={salvataggio === 'ok' ? 'esito-ok' : 'esito-no'}>
                {salvataggio === 'ok'
                  ? 'Consegna salvata'
                  : salvataggio === 'ripetuta'
                    ? 'Consegna già salvata (codice identico)'
                    : `Salvataggio non riuscito: ${salvataggio}`}
              </p>
            )}
            {(salvataggio === 'ok' || salvataggio === 'ripetuta') &&
              eserciziMateria.length > 1 && (
                <button
                  className="link-bottone"
                  onClick={() => cambiaEsercizio((indice + 1) % eserciziMateria.length)}
                >
                  Prossimo esercizio
                </button>
              )}
          </>
        ) : (
          <p className="nota">
            Per {nomeMateria} non ci sono ancora esercizi: arriveranno quelli generati dall'IA.
          </p>
        )}
      </section>

      <section className="sezione">
        <h2>
          {esercizio ? `Chiedi al tutor: ${esercizio.titolo}` : `Chiedi al tutor: ${nomeMateria}`}
        </h2>
        <p className="nota">
          {esercizio
            ? "L'insegnante vede il tuo codice e i risultati dell'ultima Prova. La chat resta salvata con questo esercizio: la ritrovi quando ci torni."
            : 'Scegli una materia con esercizi per avere il contesto del codice. La chat resta salvata con questa materia.'}
        </p>
        {messaggiTutor.length > 0 && (
          <div className="chat">
            {messaggiTutor.map((messaggio, posizione) => (
              <div
                key={posizione}
                className={messaggio.role === 'user' ? 'chat-utente' : 'chat-ia'}
              >
                <strong>{messaggio.role === 'user' ? 'Tu' : 'Insegnante'}:</strong>
                {messaggio.role === 'user' ? (
                  <p>{messaggio.content}</p>
                ) : (
                  <TestoAi testo={messaggio.content} />
                )}
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={(evento) => {
            evento.preventDefault()
            void chiediTutor()
          }}
        >
          <textarea
            value={tutorDomanda}
            onChange={(e) => setTutorDomanda(e.target.value)}
            placeholder="Es. perché il mio ciclo parte da 1?"
          ></textarea>
          <button type="submit" disabled={tutorLoading || tutorDomanda.trim().length === 0}>
            {tutorLoading ? 'Attendo la risposta...' : 'Invia'}
          </button>
        </form>
        {messaggiTutor.length > 0 && (
          <div className="bottoni">
            <button
              className="link-bottone"
              onClick={() => void azzeraChat()}
              disabled={tutorLoading}
            >
              Azzera chat
            </button>
          </div>
        )}
        <p className="errore">{tutorErrore}</p>
        {problemaChat && <p className="errore">{problemaChat}</p>}
      </section>
    </>
  )
}