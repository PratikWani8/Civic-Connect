import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  MapPin,
  QrCode,
  ShieldCheck,
} from 'lucide-react'
import { getPublicAssetByCode } from '@/firebase/infrastructureAssets'
import {
  INFRASTRUCTURE_CATEGORY_MAP,
  INSPECTION_CONDITION_MAP,
  OPERATIONAL_STATUS_MAP,
} from '@/config/infrastructureAssets'

export function PublicInfrastructurePage() {
  const { assetCode } = useParams()
  const [state, setState] = useState({ loading: true, status: null, asset: null, inspections: [] })

  useEffect(() => {
    let active = true
    setState({ loading: true, status: null, asset: null, inspections: [] })
    getPublicAssetByCode(assetCode)
      .then((res) => {
        if (active) setState({ loading: false, ...res })
      })
      .catch((err) => {
        console.error('Public asset lookup failed:', err)
        if (active) setState({ loading: false, status: 'error', asset: null, inspections: [] })
      })
    return () => {
      active = false
    }
  }, [assetCode])

  if (state.loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary-600 border-t-transparent" />
        <p className="mt-3 text-sm text-gray-500">Loading public infrastructure record...</p>
      </div>
    )
  }

  if (state.status === 'invalid_code' || state.status === 'not_found' || state.status === 'error') {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-xl font-bold text-gray-900 dark:text-white">
          {state.status === 'invalid_code'
            ? 'Invalid QR Asset Code'
            : state.status === 'error'
              ? 'Unable to Load Asset Record'
              : 'Infrastructure Asset Not Found'}
        </h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {state.status === 'invalid_code'
            ? 'The scanned QR identifier format is invalid.'
            : state.status === 'error'
              ? 'Please check your connection and try again.'
              : 'No publicly approved municipal asset matches this QR code.'}
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
        >
          Return to Civic-Connect
        </Link>
      </div>
    )
  }

  if (state.status === 'deactivated') {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <QrCode className="mx-auto h-10 w-10 text-gray-400" />
        <h1 className="mt-3 text-xl font-bold text-gray-900 dark:text-white">
          QR Code Deactivated
        </h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          This QR label for <span className="font-medium">{state.asset?.assetCode}</span> has been deactivated by municipal authorities.
        </p>
      </div>
    )
  }

  const { asset, inspections } = state
  const cat = INFRASTRUCTURE_CATEGORY_MAP[asset.category] || INFRASTRUCTURE_CATEGORY_MAP.other
  const opStatus = OPERATIONAL_STATUS_MAP[asset.operationalStatus] || OPERATIONAL_STATUS_MAP.operational
  const latestInspection = inspections[0] || null
  const latestCondition = latestInspection
    ? INSPECTION_CONDITION_MAP[latestInspection.condition]?.label || latestInspection.condition
    : 'Not Assessed'

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header Card */}
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified Public Asset Profile
              </span>
              <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
                {asset.name}
              </h1>
              <p className="text-sm text-gray-500">
                {asset.assetCode} &bull; {cat.label}
              </p>
            </div>
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${opStatus.badgeClass}`}>
              {opStatus.label}
            </span>
          </div>

          {asset.description && (
            <p className="mt-4 text-sm text-gray-700 dark:text-gray-300">{asset.description}</p>
          )}

          <div className="mt-4 flex flex-wrap gap-4 border-t border-gray-100 pt-4 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">
            {asset.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {asset.location}
              </span>
            )}
            {asset.installationDate && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                Installed: {asset.installationDate}
              </span>
            )}
          </div>
        </div>

        {/* Inspection Summary */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs text-gray-500">Latest Condition</p>
            <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">{latestCondition}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs text-gray-500">Last Inspected</p>
            <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">
              {latestInspection?.inspectionDate || 'None'}
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs text-gray-500">Verified Records</p>
            <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">{inspections.length}</p>
          </div>
        </div>

        {/* Citizen Defect Report Action (Reuses existing grievance workflow) */}
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50 p-4 sm:flex-row sm:items-center dark:border-primary-900/50 dark:bg-primary-950/30">
          <div>
            <h2 className="text-sm font-semibold text-primary-900 dark:text-primary-200">
              See a defect or damage?
            </h2>
            <p className="text-xs text-primary-800/80 dark:text-primary-300/80">
              Submit a report linked to {asset.assetCode} through the Civic-Connect grievance system.
            </p>
          </div>
          <Link
            to={`/report?assetCode=${encodeURIComponent(asset.assetCode)}&category=${encodeURIComponent(cat.label)}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
          >
            <Flag className="h-4 w-4" />
            Report Defect
          </Link>
        </div>

        {/* Verified Inspection History */}
        <div className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white">
            <ClipboardCheck className="h-5 w-5 text-emerald-600" />
            Verified Official Inspection History
          </h2>
          {inspections.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">
              No verified public inspection records are available for this asset yet.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {inspections.map((insp) => (
                <article
                  key={insp.id}
                  className="rounded-xl border border-gray-100 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-800/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified Inspection
                    </span>
                    <span className="text-xs text-gray-500">{insp.inspectionDate}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-gray-900 dark:text-white">
                    Condition: {INSPECTION_CONDITION_MAP[insp.condition]?.label || insp.condition}
                  </p>
                  {insp.description && (
                    <p className="mt-1 text-xs text-gray-700 dark:text-gray-300">{insp.description}</p>
                  )}
                  {insp.findings && (
                    <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Findings: {insp.findings}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
