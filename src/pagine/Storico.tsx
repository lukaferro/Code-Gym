import { Storico as StoricoTentativi } from '../Storico'
import { useContestoApp } from '../useContestoApp'

// La pagina Storico si limita a passare la password condivisa al componente
// esistente: tutti i dettagli stanno in src/Storico.tsx.
export function Storico() {
  const { password } = useContestoApp()
  return <StoricoTentativi password={password} />
}