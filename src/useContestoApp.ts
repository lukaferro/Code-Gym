import { createContext, useContext } from 'react'
import type { Materia } from './materie'

// Lo stato che serve a più pagine (password, obiettivo, materie) vive nel
// ContestoApp: ogni pagina lo legge con useContestoApp(). Lo stato proprio di
// una pagina (codice dell'esercizio, conversazione del test...) resta dentro
// la pagina. Qui stanno il contesto e l'hook; il provider sta in ContestoApp.tsx.
export type Contesto = {
  password: string
  cambiaPassword: (nuova: string) => void
  obiettivo: string
  cambiaObiettivo: (nuovo: string) => void
  elencoMaterie: Materia[]
  // Ogni modifica si salva subito: le pagine non pensano al salvataggio.
  applicaMaterie: (nuovo: Materia[]) => void
  materieVisibili: Materia[]
  materiaScelta: string
  cambiaMateria: (nuovaMateria: string) => void
  materiaCorrente: Materia
}

export const ContestoAttuale = createContext<Contesto | null>(null)

export function useContestoApp(): Contesto {
  const contesto = useContext(ContestoAttuale)
  if (!contesto) throw new Error('useContestoApp va usato dentro <ContestoApp>')
  return contesto
}