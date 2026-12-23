import { useState } from 'react'
import { inviaAi } from '../ai'
import { promptTutorBase } from '../tutor'
import type { Messaggio } from '../tutor'
import { useContestoApp } from '../useContestoApp'
import { TestoAi } from '../TestoAi'

// Chat libera con l'insegnante: sulla materia scelta, senza l'esercizio nel
// contesto. A differenza della chat degli esercizi questa non viene salvata:
// serve per una domanda veloce, per quello c'è la pagina Esercizi.
export function Tutor() {
  const { password, materiaCorrente } = useContestoApp()
  const [domanda, setDomanda] = useState('')
  const [messaggi, setMessaggi] = useState<Messaggio[]>([])
  const [caricamento, setCaricamento] = useState(false)
  const [errore, setErrore] = useState('')

  async function invia(): Promise<void> {
    const pulito = domanda.trim()
    if (!pulito || caricamento) return

    const nuovi: Messaggio[] = [...messaggi, { role: 'user', content: pulito }]
    setMessaggi(nuovi)
    setDomanda('')
    setCaricamento(true)
    setErrore('')

    try {
      const risposta = await inviaAi(
        [
          // il prompt delle regole viaggia come primo messaggio di sistema
          { role: 'system', content: promptTutorBase(materiaCorrente) },
          // Solo gli ultimi 8: abbastanza per ricordare, senza far crescere i token.
          ...nuovi.slice(-8),
        ],
        password
      )
      setMessaggi([...nuovi, { role: 'assistant', content: risposta }])
    } catch (err) {
      // La domanda non è andata: la rimettiamo nella casella, pronta da reinviare.
      setMessaggi(messaggi)
      setDomanda(pulito)
      setErrore(err instanceof Error ? err.message : 'Errore sconosciuto')
    } finally {
      setCaricamento(false)
    }
  }

  return (
    <section className="sezione">
      <h2>Chiedi al tutor: {materiaCorrente.nome}</h2>
      <p className="nota">
        Chat libera sulla materia {materiaCorrente.nome}, senza l'esercizio nel contesto: per le
        domande sul tuo codice usa la chat nella pagina Esercizi. Questa conversazione non viene
        salvata.
      </p>

      {messaggi.length > 0 && (
        <div className="chat">
          {messaggi.map((messaggio, posizione) => (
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
          void invia()
        }}
      >
        <textarea
          value={domanda}
          onChange={(e) => setDomanda(e.target.value)}
          placeholder="Es. qual è la differenza tra let e const?"
        ></textarea>
        <button type="submit" disabled={caricamento || domanda.trim().length === 0}>
          {caricamento ? 'Attendo la risposta...' : 'Invia'}
        </button>
      </form>

      {messaggi.length > 0 && (
        <div className="bottoni">
          <button className="link-bottone" onClick={() => setMessaggi([])} disabled={caricamento}>
            Svuota chat
          </button>
        </div>
      )}
      <p className="errore">{errore}</p>
    </section>
  )
}