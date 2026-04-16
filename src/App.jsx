import React from 'react'
import { Routes, Route, NavLink } from 'react-router-dom'
import NationalPage from './pages/NationalPage'
import RegionalPage from './pages/RegionalPage'
import MapPage from './pages/MapPage'
import Footer from './components/Footer'

export default function App() {
  return (
    <div className="app-layout">
      <nav className="app-nav">
        <NavLink to="/" className="nav-brand">
          지자체 재정·보건 분석
        </NavLink>
        <ul className="nav-links">
          <li><NavLink to="/" end>전국</NavLink></li>
          <li><NavLink to="/regional">지역별</NavLink></li>
          <li><NavLink to="/map">지도</NavLink></li>
        </ul>
      </nav>
      <main className="app-main">
        <Routes>
          <Route path="/"         element={<NationalPage />} />
          <Route path="/regional" element={<RegionalPage />} />
          <Route path="/map"      element={<MapPage />} />
        </Routes>
      </main>
      <Footer />
    </div>
  )
}
