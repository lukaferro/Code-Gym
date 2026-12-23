import { useState } from 'react'
import { GestioneMaterie } from '../GestioneMaterie'
import { esercizi } from '../esercizi'
import { promptArgomenti } from '../tutor'
import { inviaTentativo, scaricaTentativi } from '../tentativi'
import type { Tentativo } from '../tipi'
import { chiamaAi } from '../ai'
import { useContestoApp } from '../useContestoApp'

// Materie con esercizi: non si possono nascondere, sono l'unica cosa eseguibile.
const materieConEsercizi = [...new Set(esercizi.map((esercizio) => esercizio.materia))]

// Impostazioni: password, gestione delle materie e backup dei tentativi.
export function Impostazioni() {
  const { password, cambiaPassword, elencoMaterie, applicaMaterie } = useContestoApp()

  // stato del backup
  const [backupMessaggio, setBackupMessaggio] = useState('')
  const [backupInCorso, setBackupInCorso] = useState(false)

  // Argomenti proposti per la gestione materie: chiamata di servizio.
  async function suggerisciArgomenti(nome: string): Promise<string> {
    return chiamaAi(promptArgomenti(nome), 'Elenca gli argomenti.', password)
  }

  async function esportaTentativi(): Promise<void> {
    setBackupMessaggio('')
    setBackupInCorso(true)
    try {
      const tentativi = await scaricaTentativi(password)
      const contenuto = { versione: 1, esportato: new Date().toISOString(), tentativi }
      const blob = new Blob([JSON.stringify(contenuto, null, 2)], { type: 'application/json' })
      const indirizzo = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = indirizzo
      link.download = `code-gym-tentativi-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(indirizzo)
      setBackupMessaggio(`Esportati ${tentativi.length} tentativi.`)
    } catch (err) {
      setBackupMessaggio(err instanceof Error ? err.message : 'Esportazione fallita')
    } finally {
      setBackupInCorso(false)
    }
  }

  // L'import rimanda ogni riga all'API: la validazione del server vale per il file.
  async function importaTentativi(file: File): Promise<void> {
    setBackupMessaggio('')
    setBackupInCorso(true)
    let importati = 0
    try {
      const dati: unknown = JSON.parse(await file.text())
      const elenco =
        Array.isArray(dati) ? dati : ((dati as { tentativi?: unknown }).tentativi ?? [])
      if (!Array.isArray(elenco) || elenco.length === 0) {
        throw new Error('Il file non contiene tentativi')
      }
      for (const voce of elenco) {
        await inviaTentativo(voce as Tentativo, password)
        importati += 1
      }
      setBackupMessaggio(`Importati ${importati} tentativi.`)
    } catch (err) {
      const motivo = err instanceof Error ? err.message : 'Importazione fallita'
      setBackupMessaggio(
        importati > 0 ? `Importati ${importati}, poi errore: ${motivo}` : `Errore: ${motivo}`
      )
    } finally {
      setBackupInCorso(false)
    }
  }

  return (
    <>
      <section className="sezione">
        <h2>Password</h2>
        <p className="nota">
          Protegge le API: serve per salvare tentativi, test e chat. Resta in questo browser.
        </p>
        <input
          type="password"
          value={password}
          onChange={(e) => cambiaPassword(e.target.value)}
          placeholder="Password"
        />
      </section>

      <GestioneMaterie
        elenco={elencoMaterie}
        conEsercizi={materieConEsercizi}
        onCambia={applicaMaterie}
        onSuggerisci={suggerisciArgomenti}
      />

      <section className="sezione">
        <h2>Backup dei tentativi</h2>
        <p className="nota">
          Esporta scarica tutti i tentativi in un file JSON. Importa rimanda al server le righe del
          file: quelle già presenti vengono aggiunte di nuovo, con la data del giorno
          dell'importazione (il file non riporta indietro l'orologio).
        </p>
        <div className="bottoni">
          <button onClick={() => void esportaTentativi()} disabled={backupInCorso}>
            Esporta
          </button>
          <label className="bottone-file">
            Importa
            <input
              type="file"
              accept="application/json,.json"
              disabled={backupInCorso}
              onChange={(evento) => {
                const file = evento.target.files?.[0]
                // senza questo, lo stesso file non fa partire un secondo onChange
                evento.target.value = ''
                if (file) void importaTentativi(file)
              }}
            />
          </label>
        </div>
        <p className="nota">{backupMessaggio}</p>
      </section>
    </>
  )
}