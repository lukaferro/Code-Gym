import type { Messaggio } from './tutor'

// Un solo punto per parlare con l'IA: cambia il prompt, non il resto.
// La password arriva dal contesto condiviso (ContestoApp) e viaggia solo
// nell'header: il browser non parla mai direttamente con i provider.
export async function inviaAi(messaggi: Messaggio[], password: string): Promise<string> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-app-password': password,
    },
    body: JSON.stringify({ messages: messaggi }),
  })
  if (!res.ok) {
    const dettaglio: { error?: string } = await res.json()
    throw new Error(dettaglio.error ?? `Errore ${res.status}`)
  }
  const data: { text?: string } = await res.json()
  if (!data.text) throw new Error('Risposta vuota')
  return data.text
}

// Una domanda secca: indizi, lezione e "Cosa non va?" non hanno memoria.
export async function chiamaAi(
  sistema: string,
  utente: string,
  password: string
): Promise<string> {
  return inviaAi(
    [
      { role: 'system', content: sistema },
      { role: 'user', content: utente },
    ],
    password
  )
}