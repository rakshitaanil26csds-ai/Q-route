import { Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import ComparePage from './pages/ComparePage'
import HomePage from './pages/HomePage'
import LocationsPage from './pages/LocationsPage'
import ReportsPage from './pages/ReportsPage'
import ResultsPage from './pages/ResultsPage'
import RouteMapPage from './pages/RouteMapPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="locations" element={<LocationsPage />} />
        <Route path="map" element={<RouteMapPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="results" element={<ResultsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
