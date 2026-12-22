import { useMemo, useEffect } from 'react'
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Polygon,
  Popup,
  CircleMarker,
  useMapEvents,
  useMap,
} from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  UTILITY_CATEGORIES,
  UTILITY_CATEGORY_MAP,
  RISK_LEVELS,
  RISK_LEVEL_MAP,
  VERIFICATION_STATUS_MAP,
} from '@/config/undergroundUtilities'
import { getGeometryCenter } from '@/utils/utilityGeospatial'

const DEFAULT_CENTER = [28.6139, 77.209]
const DEFAULT_ZOOM = 13

function MapClickHandler({ drawMode, onMapClick }) {
  useMapEvents({
    click(e) {
      if (drawMode && onMapClick) {
        onMapClick([e.latlng.lng, e.latlng.lat])
      }
    },
  })
  return null
}

function FitToSelected({ targetCenter }) {
  const map = useMap()
  useEffect(() => {
    if (targetCenter && Array.isArray(targetCenter) && targetCenter.length === 2) {
      map.flyTo(targetCenter, Math.max(map.getZoom(), 15), { duration: 0.6 })
    }
  }, [map, targetCenter])
  return null
}

function createUtilityIcon(color, isVerified) {
  return L.divIcon({
    className: 'custom-utility-marker',
    html: `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:9999px;background:${color};border:2px ${isVerified ? 'solid' : 'dashed'} #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.45);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })
}

export function UndergroundUtilityMap({
  utilities = [],
  excavations = [],
  conflicts = [],
  selectedUtilityId = null,
  selectedExcavationId = null,
  onSelectUtility,
  onSelectExcavation,
  onSelectConflict,
  drawMode = false,
  draftCoords = [],
  onMapClick,
  heightClass = 'h-[460px]',
}) {
  const center = useMemo(() => {
    if (selectedUtilityId) {
      const u = utilities.find((item) => item.id === selectedUtilityId)
      const c = u ? getGeometryCenter(u.geometry) : null
      if (c) return c
    }
    if (selectedExcavationId) {
      const ex = excavations.find((item) => item.id === selectedExcavationId)
      const c = ex ? getGeometryCenter(ex.geometry) : null
      if (c) return c
    }
    const firstGeom = utilities[0]?.geometry || excavations[0]?.geometry
    return (firstGeom && getGeometryCenter(firstGeom)) || DEFAULT_CENTER
  }, [utilities, excavations, selectedUtilityId, selectedExcavationId])

  const conflictByUtilityId = useMemo(() => {
    const map = new Map()
    for (const c of conflicts) {
      if (!map.has(c.utilityId)) {
        map.set(c.utilityId, c)
      }
    }
    return map
  }, [conflicts])

  const draftLatLngs = useMemo(
    () => draftCoords.map((coord) => [coord[1], coord[0]]),
    [draftCoords]
  )

  return (
    <div className="space-y-3">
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
          <MapClickHandler drawMode={drawMode} onMapClick={onMapClick} />
          <FitToSelected targetCenter={selectedUtilityId || selectedExcavationId ? center : null} />

          {/* Underground Utilities */}
          {utilities.map((utility) => {
            const cat = UTILITY_CATEGORY_MAP[utility.category] || UTILITY_CATEGORY_MAP.other
            const isVerified = utility.verificationStatus === 'verified'
            const geom = utility.geometry
            if (!geom) return null
            const dash = isVerified ? cat.dashArray : '4 6'
            const hasConflict = conflictByUtilityId.get(utility.id)
            const weight = utility.id === selectedUtilityId ? 6 : 4

            const popupContent = (
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-gray-900">{utility.name}</p>
                <p className="text-gray-600">{utility.utilityCode} &bull; {cat.label}</p>
                <p className="text-gray-600">Dept: {utility.ownerDepartment}</p>
                <p className="text-gray-600">
                  Depth: {utility.estimatedDepthMeters != null ? `${utility.estimatedDepthMeters} m` : 'Unknown'}
                </p>
                <p className="text-gray-600">
                  Verification: {VERIFICATION_STATUS_MAP[utility.verificationStatus]?.label || utility.verificationStatus}
                </p>
                {hasConflict && (
                  <p className="font-medium text-red-700">
                    Active Conflict Risk: {RISK_LEVEL_MAP[hasConflict.riskLevel]?.label || hasConflict.riskLevel}
                  </p>
                )}
              </div>
            )

            if (geom.type === 'Point') {
              return (
                <Marker
                  key={utility.id}
                  position={[geom.coordinates[1], geom.coordinates[0]]}
                  icon={createUtilityIcon(cat.color, isVerified)}
                  eventHandlers={{ click: () => onSelectUtility?.(utility) }}
                >
                  <Popup>{popupContent}</Popup>
                </Marker>
              )
            }

            if (geom.type === 'LineString') {
              const positions = geom.coordinates.map(([lng, lat]) => [lat, lng])
              return (
                <Polyline
                  key={utility.id}
                  positions={positions}
                  pathOptions={{
                    color: cat.color,
                    weight,
                    opacity: isVerified ? 0.95 : 0.65,
                    dashArray: dash || undefined,
                  }}
                  eventHandlers={{ click: () => onSelectUtility?.(utility) }}
                >
                  <Popup>{popupContent}</Popup>
                </Polyline>
              )
            }

            if (geom.type === 'Polygon') {
              const positions = geom.coordinates[0].map(([lng, lat]) => [lat, lng])
              return (
                <Polygon
                  key={utility.id}
                  positions={positions}
                  pathOptions={{
                    color: cat.color,
                    fillColor: cat.color,
                    fillOpacity: isVerified ? 0.25 : 0.12,
                    weight: 2,
                    dashArray: dash || undefined,
                  }}
                  eventHandlers={{ click: () => onSelectUtility?.(utility) }}
                >
                  <Popup>{popupContent}</Popup>
                </Polygon>
              )
            }

            return null
          })}

          {/* Excavation Zones */}
          {excavations.map((exc) => {
            const geom = exc.geometry
            if (!geom || geom.type !== 'Polygon') return null
            const positions = geom.coordinates[0].map(([lng, lat]) => [lat, lng])
            const isSelected = exc.id === selectedExcavationId

            return (
              <Polygon
                key={exc.id}
                positions={positions}
                pathOptions={{
                  color: isSelected ? '#1d4ed8' : '#0f172a',
                  fillColor: '#3b82f6',
                  fillOpacity: isSelected ? 0.3 : 0.16,
                  weight: isSelected ? 3 : 2,
                  dashArray: '6 4',
                }}
                eventHandlers={{ click: () => onSelectExcavation?.(exc) }}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-gray-900">{exc.name}</p>
                    <p className="text-gray-600">{exc.excavationCode} &bull; {exc.department}</p>
                    <p className="text-gray-600">
                      Planned Depth: {exc.plannedDepthMeters != null ? `${exc.plannedDepthMeters} m` : 'Unknown'}
                    </p>
                    <p className="text-gray-600">Status: {exc.status}</p>
                  </div>
                </Popup>
              </Polygon>
            )
          })}

          {/* Conflict Indicators */}
          {conflicts.map((conflict) => {
            const utility = utilities.find((u) => u.id === conflict.utilityId)
            const centerPt = utility ? getGeometryCenter(utility.geometry) : null
            if (!centerPt) return null
            const risk = RISK_LEVEL_MAP[conflict.riskLevel] || RISK_LEVEL_MAP.needs_review
            return (
              <CircleMarker
                key={conflict.id}
                center={centerPt}
                radius={conflict.riskLevel === 'critical' ? 11 : 8}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: risk.color,
                  fillOpacity: 0.85,
                }}
                eventHandlers={{ click: () => onSelectConflict?.(conflict) }}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-gray-900">
                      {risk.label} Risk Conflict
                    </p>
                    <p className="text-gray-600">
                      {conflict.excavationCode} vs {conflict.utilityCode}
                    </p>
                    <p className="text-gray-600">
                      {conflict.intersects
                        ? 'Direct spatial overlap'
                        : conflict.distanceMeters != null
                          ? `Distance: ${conflict.distanceMeters} m`
                          : 'Distance unavailable'}
                    </p>
                  </div>
                </Popup>
              </CircleMarker>
            )
          })}

          {/* Interactive Draft Geometry Preview */}
          {drawMode && draftLatLngs.length >= 2 && (
            <Polyline
              positions={draftLatLngs}
              pathOptions={{ color: '#2563eb', weight: 3, dashArray: '5 5' }}
            />
          )}
          {drawMode && draftLatLngs.length >= 3 && (
            <Polygon
              positions={draftLatLngs}
              pathOptions={{ color: '#2563eb', fillColor: '#60a5fa', fillOpacity: 0.2 }}
            />
          )}
          {drawMode &&
            draftLatLngs.map((pt, idx) => (
              <CircleMarker
                key={`draft-${idx}`}
                center={pt}
                radius={5}
                pathOptions={{ color: '#1d4ed8', fillColor: '#ffffff', fillOpacity: 1, weight: 2 }}
              />
            ))}
        </MapContainer>

        {drawMode && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-[1000] -translate-x-1/2 rounded-full bg-blue-700 px-3 py-1 text-xs font-medium text-white shadow">
            Click on the map to place points ({draftCoords.length} added)
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-xs dark:border-gray-800 dark:bg-gray-900">
        <span className="font-semibold text-gray-700 dark:text-gray-200">Utilities:</span>
        {UTILITY_CATEGORIES.map((cat) => (
          <span key={cat.id} className="inline-flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: cat.color }}
            />
            {cat.label}
          </span>
        ))}
        <span className="ml-auto font-semibold text-gray-700 dark:text-gray-200">Risk:</span>
        {RISK_LEVELS.map((level) => (
          <span key={level.id} className="inline-flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: level.color }}
            />
            {level.label}
          </span>
        ))}
        <span className="text-gray-500 dark:text-gray-400">
          Solid = Verified &bull; Dashed = Estimated/Unverified
        </span>
      </div>
    </div>
  )
}
