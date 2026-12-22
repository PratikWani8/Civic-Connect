import { useMemo } from 'react'
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Popup,
  CircleMarker,
  useMapEvents,
} from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  BARRIER_CATEGORIES,
  BARRIER_CATEGORY_MAP,
  BARRIER_RESOLUTION_MAP,
  BARRIER_SEVERITY_MAP,
  BARRIER_VERIFICATION_MAP,
} from '@/config/accessibility'

const DEFAULT_CENTER = [28.6139, 77.209]
const DEFAULT_ZOOM = 13

function MapClickListener({ active, onMapClick }) {
  useMapEvents({
    click(e) {
      if (active && onMapClick) {
        onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng })
      }
    },
  })
  return null
}

function createBarrierIcon(color, verificationStatus, resolutionStatus) {
  const isResolved = resolutionStatus === 'resolved'
  const isVerified = verificationStatus === 'verified'
  const borderStyle = isVerified ? 'solid' : 'dashed'
  const opacity = isResolved ? '0.55' : '1'

  return L.divIcon({
    className: 'accessibility-barrier-marker',
    html: `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:9999px;background:${isResolved ? '#10b981' : color};border:2px ${borderStyle} #ffffff;opacity:${opacity};box-shadow:0 1px 4px rgba(0,0,0,0.45);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })
}

export function AccessibilityBarrierMap({
  barriers = [],
  routes = [],
  selectedRouteId = null,
  origin = null,
  destination = null,
  pickedLocation = null,
  pickMode = null, // null | 'origin' | 'destination' | 'report'
  onMapClick,
  onSelectBarrier,
  heightClass = 'h-[420px]',
}) {
  const center = useMemo(() => {
    if (origin) return [origin.lat, origin.lng]
    if (pickedLocation) return [pickedLocation.lat, pickedLocation.lng]
    const firstValid = barriers.find(
      (b) => typeof b.location?.latitude === 'number' && typeof b.location?.longitude === 'number'
    )
    if (firstValid) return [firstValid.location.latitude, firstValid.location.longitude]
    return DEFAULT_CENTER
  }, [barriers, origin, pickedLocation])

  return (
    <div className="space-y-2.5">
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 ${heightClass}`}
      >
        <MapContainer
          center={center}
          zoom={DEFAULT_ZOOM}
          scrollWheelZoom
          className="h-full w-full z-0"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickListener active={Boolean(pickMode)} onMapClick={onMapClick} />

          {/* Candidate Routes */}
          {routes.map((route) => {
            const coords = route.geometry?.coordinates || []
            if (coords.length < 2) return null
            const positions = coords.map(([lng, lat]) => [lat, lng])
            const isSelected = route.id === selectedRouteId
            const hasCritical = route.barriers?.some(
              (b) => b.severity === 'critical' && b.verificationStatus === 'verified'
            )
            const color = isSelected
              ? hasCritical
                ? '#dc2626'
                : route.barrierCount === 0
                  ? '#059669'
                  : '#2563eb'
              : '#94a3b8'

            return (
              <Polyline
                key={route.id}
                positions={positions}
                pathOptions={{
                  color,
                  weight: isSelected ? 5 : 3,
                  opacity: isSelected ? 0.92 : 0.6,
                  dashArray: route.source === 'fallback_estimate' ? '6 6' : undefined,
                }}
              />
            )
          })}

          {/* Barrier Markers */}
          {barriers.map((barrier) => {
            const lat = barrier.location?.latitude
            const lng = barrier.location?.longitude
            if (typeof lat !== 'number' || typeof lng !== 'number') return null
            const cat = BARRIER_CATEGORY_MAP[barrier.category] || BARRIER_CATEGORY_MAP.other
            const sev = BARRIER_SEVERITY_MAP[barrier.severity] || BARRIER_SEVERITY_MAP.medium
            const ver = BARRIER_VERIFICATION_MAP[barrier.verificationStatus] || BARRIER_VERIFICATION_MAP.pending
            const res = BARRIER_RESOLUTION_MAP[barrier.resolutionStatus] || BARRIER_RESOLUTION_MAP.reported

            return (
              <Marker
                key={barrier.id}
                position={[lat, lng]}
                icon={createBarrierIcon(cat.color, barrier.verificationStatus, barrier.resolutionStatus)}
                eventHandlers={{ click: () => onSelectBarrier?.(barrier) }}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-gray-900">{barrier.title}</p>
                    <p className="text-gray-600">{cat.label}</p>
                    <p className="text-gray-600">
                      Severity: {sev.label} &bull; {ver.label}
                    </p>
                    <p className="text-gray-600">Status: {res.label}</p>
                    {barrier.address && <p className="text-gray-500">{barrier.address}</p>}
                    {barrier.description && <p className="text-gray-700">{barrier.description}</p>}
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {/* Origin / Destination / Picked Pins */}
          {origin && (
            <CircleMarker
              center={[origin.lat, origin.lng]}
              radius={8}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }}
            >
              <Popup>Starting point</Popup>
            </CircleMarker>
          )}
          {destination && (
            <CircleMarker
              center={[destination.lat, destination.lng]}
              radius={8}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }}
            >
              <Popup>Destination</Popup>
            </CircleMarker>
          )}
          {pickedLocation && (
            <CircleMarker
              center={[pickedLocation.lat, pickedLocation.lng]}
              radius={8}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 }}
            >
              <Popup>Selected barrier location</Popup>
            </CircleMarker>
          )}
        </MapContainer>

        {pickMode && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-[1000] -translate-x-1/2 rounded-full bg-blue-700 px-3 py-1 text-xs font-medium text-white shadow">
            Click the map to select {pickMode === 'report' ? 'barrier location' : pickMode}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs dark:border-gray-800 dark:bg-gray-900">
        <span className="font-semibold text-gray-700 dark:text-gray-200">Barriers:</span>
        {BARRIER_CATEGORIES.slice(0, 6).map((cat) => (
          <span key={cat.id} className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-300">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
            {cat.label}
          </span>
        ))}
        <span className="ml-auto text-gray-500 dark:text-gray-400">
          Solid = Verified &bull; Dashed = Unverified &bull; Green = Resolved
        </span>
      </div>
    </div>
  )
}
