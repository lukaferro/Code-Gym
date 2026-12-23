import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import './Layout.css'

const voci = [
  { path: '/', label: 'Home', icon: '🏠' },
  { path: '/esercizi', label: 'Esercizi', icon: '💻' },
  { path: '/tutor', label: 'Tutor', icon: '🎓' },
  { path: '/test', label: 'Test', icon: '📊' },
  { path: '/storico', label: 'Storico', icon: '📜' },
  { path: '/impostazioni', label: 'Impostazioni', icon: '⚙️' },
]

export function Layout() {
  const [menuAperto, setMenuAperto] = useState(false)

  return (
    <div className="layout">
      <aside className={`sidebar ${menuAperto ? 'aperta' : ''}`}>
        <div className="sidebar-header">
          <h1 className="logo">Code-Gym</h1>
          <button
            className="menu-toggle"
            onClick={() => setMenuAperto(!menuAperto)}
            aria-label="Menu"
          >
            ☰
          </button>
        </div>
        <nav className="nav">
          {voci.map((voce) => (
            <NavLink
              key={voce.path}
              to={voce.path}
              className={({ isActive }) => `nav-link ${isActive ? 'attiva' : ''}`}
              onClick={() => setMenuAperto(false)}
            >
              <span className="icon">{voce.icon}</span>
              <span className="label">{voce.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
