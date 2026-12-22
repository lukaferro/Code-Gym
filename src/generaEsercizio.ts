import type { Materia } from './materie.ts'
import type { Esercizio } from './esercizi.ts'

// Prompt per generare un esercizio nuovo, basato sul livello e sugli errori recenti.
export function promptGeneraEsercizio(
  materia: Materia,
  livello: 'riscaldamento' | 'facile' | 'medio' | 'difficile',
  erroriRecenti: string[]
): string {
  const errori = erroriRecenti.length > 0
    ? `Errori recenti dello studente: ${erroriRecenti.slice(0, 3).join(', ')}.`
    : ''

  return [
    'Sei Jack, il maestro di Luca.',
    `Devi generare un esercizio di ${materia.nome} di livello "${livello}".`,
    errori,
    '',
    'L\'esercizio deve essere:',
    '- Un problema concreto, non astratto.',
    '- Risolvibile in 5-15 minuti.',
    '- Con test chiari (input e output atteso).',
    '- Diverso dagli esercizi base (somma, vocali, stringhe invertite).',
    '',
    'Formato della risposta (JSON):',
    '```json',
    '{',
    '  "titolo": "nome breve dell\'esercizio",',
    '  "testo": "consegna completa, in italiano",',
    '  "categoria": "argomento principale (es. array, stringhe, oggetti)",',
    '  "nomeFunzione": "nome della funzione da scrivere",',
    '  "codiceIniziale": "function nomeFunzione(parametri) {\\n  // scrivi qui il tuo codice\\n}",',
    '  "test": [',
    '    { "input": [valori], "atteso": "risultato atteso" },',
    '    ...altri 2-4 test',
    '  ],',
    '  "soluzione": "codice completo della soluzione di riferimento"',
    '}',
    '```',
    '',
    'Regole:',
    '- La soluzione DEVE passare tutti i test.',
    '- I test devono coprire casi normali e almeno un caso limite.',
    '- Non usare esercizi già comuni (somma, vocali, stringa invertita).',
    '- Usa nomi di variabili e funzioni in inglese.',
    '- La consegna deve essere chiara e completa.',
    '',
    'Rispondi SOLO con il JSON, senza spiegazioni.',
  ].join('\n')
}

// Estrae il JSON dalla risposta dell'IA.
export function estraiEsercizio(risposta: string): Esercizio | null {
  try {
    // Rimuove i marker di codice markdown se presenti
    const json = risposta.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    const dati = JSON.parse(json)

    // Validazione minima
    if (!dati.titolo || !dati.testo || !dati.nomeFunzione || !dati.codiceIniziale) {
      return null
    }
    if (!Array.isArray(dati.test) || dati.test.length === 0) {
      return null
    }
    if (!dati.soluzione) {
      return null
    }

    return {
      id: `generato-${Date.now()}`,
      materia: '', // verrà impostato dal chiamante
      titolo: dati.titolo,
      testo: dati.testo,
      categoria: dati.categoria || 'generale',
      difficolta: 'facile', // verrà impostato dal chiamante
      nomeFunzione: dati.nomeFunzione,
      codiceIniziale: dati.codiceIniziale,
      test: dati.test,
    }
  } catch {
    return null
  }
}
