import { useEffect, useRef, useState } from 'react'
import { inviaAi } from '../ai'
import { promptTestLivello } from '../tutor'
import type { Messaggio } from '../tutor'
import { eliminaProfilo, estraiProfilo, inviaProfilo, scaricaProfilo } from '../profili'
import { useContestoApp } from '../useContestoApp'
import { TestoAi } from '../TestoAi'

// Il test di livello: una conversazione per materia, salvata su Turso a ogni
// risposta. La materia è quella scelta nelle pagine (contesto condiviso).
export function Test() {
  const { password, materiaScelta, materiaCorrente } = useContestoApp()

  // stato del test di livello
  const [conversazione, setConversazione] = useState<Messaggio[]>([])
  const [bozza, setBozza] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [chatErrore, setChatErrore] = useState('')
  // '' = nessun test, 'carico' = lettura, 'salvo'/'salvato' = scrittura, 'errore' = non salvato
  const [statoTest, setStatoTest] = useState<'' | 'carico' | 'salvo' | 'salvato' | 'errore'>('')
  const [profiloCopiato, setProfiloCopiato] = useState(false)
  // Materia del test già caricato: evita di rileggere e sovrascrivere a ogni cambio password.
  const profiloCaricatoPer = useRef('')

  // base esplicito: dopo "Inizia test" lo stato conversazione non è ancora aggiornato
  async function inviaMessaggio(
    testo: string,
    base: Messaggio[] = conversazione
  ): Promise<void> {
    const pulito = testo.trim()
    if (!pulito || chatLoading) return

    const materiaTest = materiaCorrente.id
    const nuovi: Messaggio[] = [...base, { role: 'user', content: pulito }]
    setConversazione(nuovi)
    setBozza('')
    setChatLoading(true)
    setChatErrore('')

    try {
      const risposta = await inviaAi(
        [
          // il prompt delle regole viaggia come primo messaggio di sistema
          { role: 'system', content: promptTestLivello(materiaCorrente) },
          ...nuovi,
        ],
        password
      )
      const aggiornata: Messaggio[] = [...nuovi, { role: 'assistant', content: risposta }]
      setConversazione(aggiornata)
      setProfiloCopiato(false)
      // Il test si salva a ogni risposta: chiudere la pagina non lo cancella.
      void salvaTest(materiaTest, aggiornata)
    } catch (err) {
      // la conversazione resta com'era: si può riprovare senza perdere le risposte
      setChatErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setChatLoading(false)
    }
  }

  async function salvaTest(materia: string, messaggi: Messaggio[]): Promise<void> {
    setStatoTest('salvo')
    try {
      await inviaProfilo(
        { materia, conversazione: messaggi, profilo: estraiProfilo(messaggi) },
        password
      )
      setStatoTest('salvato')
    } catch {
      setStatoTest('errore')
    }
  }

  // Riprende il test salvato quando cambi materia o ricarichi la pagina.
  useEffect(() => {
    if (!password) return
    const materia = materiaScelta
    // Già caricato (o appena azzerato): non sovrascrivere la conversazione viva.
    if (profiloCaricatoPer.current === materia) return

    let annullato = false
    void (async () => {
      setStatoTest('carico')
      try {
        const salvato = await scaricaProfilo(materia, password)
        if (annullato) return
        profiloCaricatoPer.current = materia
        setConversazione(salvato?.conversazione ?? [])
        setStatoTest(salvato ? 'salvato' : '')
      } catch {
        if (!annullato) {
          profiloCaricatoPer.current = ''
          setStatoTest('errore')
        }
      }
    })()

    return () => {
      annullato = true
    }
  }, [materiaScelta, password])

  function iniziaTest(): void {
    setChatErrore('')
    setProfiloCopiato(false)
    void inviaMessaggio('Iniziamo il test di livello.', [])
  }

  async function azzeraTest(): Promise<void> {
    if (!window.confirm('Cancellare il test di livello salvato per questa materia?')) return
    setChatErrore('')
    setChatLoading(true)
    try {
      await eliminaProfilo(materiaCorrente.id, password)
      setConversazione([])
      setBozza('')
      setProfiloCopiato(false)
      setStatoTest('')
      profiloCaricatoPer.current = materiaCorrente.id
    } catch (err) {
      setChatErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setChatLoading(false)
    }
  }

  async function copiaProfilo(): Promise<void> {
    const profilo = estraiProfilo(conversazione)
    if (!profilo) return
    try {
      await navigator.clipboard.writeText(profilo)
      setProfiloCopiato(true)
    } catch {
      setProfiloCopiato(false)
    }
  }

  // Estratto a ogni disegno dalla conversazione: nessuno stato in più da tenere allineato.
  const profiloTest = estraiProfilo(conversazione)

  return (
    <section className="sezione">
      <h2>Test di livello: {materiaCorrente.nome}</h2>
      <div className="bottoni">
        {conversazione.length === 0 && (
          <button onClick={iniziaTest} disabled={chatLoading}>
            {chatLoading ? 'Attendo la risposta...' : 'Inizia test'}
          </button>
        )}
        {conversazione.length > 0 && (
          <button onClick={() => void azzeraTest()} disabled={chatLoading}>
            Azzera test
          </button>
        )}
        {profiloTest && (
          <button className="link-bottone" onClick={() => void copiaProfilo()}>
            {profiloCopiato ? 'Profilo copiato' : 'Copia profilo'}
          </button>
        )}
      </div>

      {statoTest && (
        <p className={statoTest === 'errore' ? 'errore' : 'nota'}>
          {statoTest === 'carico'
            ? 'Carico il test salvato...'
            : statoTest === 'salvo'
              ? 'Salvo il test...'
              : statoTest === 'salvato'
                ? 'Test salvato su Turso.'
                : 'Test non salvato: controlla la password o la rete.'}
        </p>
      )}

      {conversazione.length === 0 ? (
        <p className="nota">
          L'insegnante farà 8-10 domande, una alla volta, e alla fine ti lascerà un profilo.
        </p>
      ) : (
        <div className="chat">
          {conversazione.map((messaggio, posizione) => (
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

      {!profiloTest && (
        <form
          onSubmit={(evento) => {
            evento.preventDefault()
            void inviaMessaggio(bozza)
          }}
        >
          <textarea
            value={bozza}
            onChange={(e) => setBozza(e.target.value)}
            placeholder="Scrivi la tua risposta..."
          ></textarea>
          <button type="submit" disabled={chatLoading || bozza.trim().length === 0}>
            Rispondi
          </button>
        </form>
      )}
      <p className="errore">{chatErrore}</p>
    </section>
  )
}