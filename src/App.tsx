import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { Layout } from './Layout'
import { ContestoApp } from './ContestoApp'
import { Home } from './pagine/Home'
import { Esercizi } from './pagine/Esercizi'
import { Tutor } from './pagine/Tutor'
import { Test } from './pagine/Test'
import { Storico } from './pagine/Storico'
import { Impostazioni } from './pagine/Impostazioni'

// Ogni rotta è una pagina; il Layout (sidebar e menu) sta intorno a tutte.
// Lo stato condiviso (password, materia, obiettivo) vive nel ContestoApp:
// qui ci sono solo le rotte, nessuna logica.
function App() {
  return (
    <BrowserRouter>
      <ContestoApp>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/esercizi" element={<Esercizi />} />
            <Route path="/tutor" element={<Tutor />} />
            <Route path="/test" element={<Test />} />
            <Route path="/storico" element={<Storico />} />
            <Route path="/impostazioni" element={<Impostazioni />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </ContestoApp>
    </BrowserRouter>
  )
}

export default App