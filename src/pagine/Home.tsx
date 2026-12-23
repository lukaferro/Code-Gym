import { esercizi } from '../esercizi'
import { useContestoApp } from '../useContestoApp'

// La home: benvenuto, obiettivo e una fotografia di cosa c'è da fare.
export function Home() {
  const { obiettivo, cambiaObiettivo, materieVisibili, materiaCorrente } = useContestoApp()
  const eserciziMateria = esercizi.filter((singolo) => singolo.materia === materiaCorrente.id)

  return (
    <>
      {/* Benvenuto e obiettivo */}
      <section className="sezione benvenuto">
        <h1>Ciao Luca</h1>
        <div className="obiettivo-container">
          <label htmlFor="obiettivo" className="nota">
            Il mio obiettivo:
          </label>
          <input
            id="obiettivo"
            type="text"
            value={obiettivo}
            onChange={(e) => cambiaObiettivo(e.target.value)}
            placeholder="es. imparare React, prepararmi per marzo..."
            className="obiettivo-input"
          />
        </div>
      </section>

      <section className="sezione">
        <h2>La mia situazione</h2>
        <ul className="nota">
          <li>{materieVisibili.length} materie nel menu</li>
          <li>{esercizi.length} esercizi disponibili</li>
          <li>
            {eserciziMateria.length} esercizi per {materiaCorrente.nome} (la materia scelta)
          </li>
        </ul>
        <p className="nota">
          I tentativi li trovi nello Storico; test di livello, tutor ed esercizi sono nelle altre
          pagine del menu. La password si cambia in Impostazioni.
        </p>
      </section>
    </>
  )
}