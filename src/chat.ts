import type { Messaggio } from './tutor.ts'

// La chat del tutor si legge e si salva passando dall'API protetta, come i tentativi.
// Chiave: materia + esercizio (esercizio vuoto per le materie senza esercizi).
function indirizzo(materia: string, esercizioId: string): string {
  return `/api/chat?materia=${encodeURIComponent(materia)}&esercizio=${encodeURIComponent(esercizioId)}`
}

export async function scaricaChat(
  materia: string,
  esercizioId: string,
  password: string
): Promise<Messaggio[]> {
  const res = await fetch(indirizzo(materia, esercizioId), {
    headers: { 'x-app-password': password },
  })
  if (!res.ok) {
    const dettaglio = (await res.json()) as { error?: string }
    throw new Error(dettaglio.error ?? `Errore ${res.status}`)
  }
  const dati = (await res.json()) as { chat?: { messaggi?: Messaggio[] } | null }
  return dati.chat?.messaggi ?? []
}

export async function inviaChat(
  chat: { materia: string; esercizioId: string; messaggi: Messaggio[] },
  password: string
): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-app-password': password,
    },
    body: JSON.stringify(chat),
  })
  if (!res.ok) {
    const dettaglio = (await res.json()) as { error?: string }
    throw new Error(dettaglio.error ?? `Errore ${res.status}`)
  }
}

export async function eliminaChat(
  materia: string,
  esercizioId: string,
  password: string
): Promise<void> {
  const res = await fetch(indirizzo(materia, esercizioId), {
    method: 'DELETE',
    headers: { 'x-app-password': password },
  })
  if (!res.ok) {
    const dettaglio = (await res.json()) as { error?: string }
    throw new Error(dettaglio.error ?? `Errore ${res.status}`)
  }
}

// Il server accetta al massimo 40 messaggi: teniamo i più recenti.
// Funzione pura, la usano la pagina e gli script di prova.
export function ultimiMessaggi(messaggi: Messaggio[], massimo = 40): Messaggio[] {
  return messaggi.slice(-massimo)
}
