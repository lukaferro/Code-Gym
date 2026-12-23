import { useState, type ReactNode } from 'react'
import type { Materia } from './materie'
import { leggiMaterie, salvaMaterie } from './materieStore'
import { ContestoAttuale, type Contesto } from './useContestoApp'

// Letta una volta sola, al caricamento del file: dentro il componente sarebbe
// una lettura impura a ogni disegno.
const passwordSalvata =
  typeof localStorage === 'undefined' ? '' : (localStorage.getItem('code-gym-password') ?? '')

// Obiettivo di Luca, salvato nel browser.
const obiettivoSalvato =
  typeof localStorage === 'undefined' ? '' : (localStorage.getItem('code-gym-obiettivo') ?? '')

// Materie salvate nel browser, lette una volta sola come la password.
const materieIniziali = leggiMaterie()

// Ultima materia usata, letta una volta sola come la password.
const materiaSalvata =
  typeof localStorage === 'undefined'
    ? 'javascript'
    : (localStorage.getItem('code-gym-materia') ?? 'javascript')

const materieVisibiliIniziali = materieIniziali.filter((materia) => !materia.nascosta)
// Se quell'id non esiste più, si riparte dalla prima materia del menu.
const materiaIniziale = materieVisibiliIniziali.some((materia) => materia.id === materiaSalvata)
  ? materiaSalvata
  : (materieVisibiliIniziali[0]?.id ?? 'javascript')

// Il provider delle pagine: tiene lo stato condiviso e lo mette nel contesto.
export function ContestoApp({ children }: { children: ReactNode }) {
  const [password, setPassword] = useState(passwordSalvata)
  const [obiettivo, setObiettivo] = useState(obiettivoSalvato)
  const [elencoMaterie, setElencoMaterie] = useState<Materia[]>(materieIniziali)
  const [materiaScelta, setMateriaScelta] = useState(materiaIniziale)

  const materieVisibili = elencoMaterie.filter((materia) => !materia.nascosta)
  const materiaCorrente =
    elencoMaterie.find((materia) => materia.id === materiaScelta) ??
    materieVisibili[0] ??
    materieIniziali[0]

  function cambiaObiettivo(nuovo: string): void {
    setObiettivo(nuovo)
    if (nuovo) localStorage.setItem('code-gym-obiettivo', nuovo)
    else localStorage.removeItem('code-gym-obiettivo')
  }

  function cambiaPassword(nuova: string): void {
    setPassword(nuova)
    if (nuova) localStorage.setItem('code-gym-password', nuova)
    else localStorage.removeItem('code-gym-password')
  }

  // La parte condivisa del cambio materia: stato e memoria del browser.
  // Il reset dello stato della pagina esercizi lo fa la pagina stessa.
  function cambiaMateria(nuovaMateria: string): void {
    setMateriaScelta(nuovaMateria)
    localStorage.setItem('code-gym-materia', nuovaMateria)
  }

  // Ogni modifica alle materie si salva subito e non deve lasciare le pagine
  // su una materia appena nascosta.
  function applicaMaterie(nuovo: Materia[]): void {
    setElencoMaterie(nuovo)
    salvaMaterie(nuovo)
    const visibili = nuovo.filter((materia) => !materia.nascosta)
    if (!visibili.some((materia) => materia.id === materiaScelta)) {
      cambiaMateria(visibili[0]?.id ?? 'javascript')
    }
  }

  const valore: Contesto = {
    password,
    cambiaPassword,
    obiettivo,
    cambiaObiettivo,
    elencoMaterie,
    applicaMaterie,
    materieVisibili,
    materiaScelta,
    cambiaMateria,
    materiaCorrente,
  }

  return <ContestoAttuale.Provider value={valore}>{children}</ContestoAttuale.Provider>
}