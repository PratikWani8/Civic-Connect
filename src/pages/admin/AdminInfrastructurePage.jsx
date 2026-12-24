import { useState, useEffect, useMemo } from 'react'
import { toast } from 'react-hot-toast'
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldOff,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import {
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_CATEGORY_MAP,
  INSPECTION_CONDITIONS,
  INSPECTION_CONDITION_MAP,
  INSPECTION_VERIFICATION_MAP,
  OPERATIONAL_STATUSES,
  OPERATIONAL_STATUS_MAP,
} from '@/config/infrastructureAssets'
import {
  createAssetInspection,
  createInfrastructureAsset,
  regenerateAssetQrCode,
  setAssetQrStatus,
  subscribeAssetInspections,
  subscribeInfrastructureAssets,
  updateInspectionVerification,
} from '@/firebase/infrastructureAssets'
import {
  buildPublicAssetUrl,
  generateQrPngDataUrl,
  generateQrSvgString,
} from '@/utils/infrastructureQr'

const EMPTY_ASSET = {
  assetCode: '',
  name: '',
  category: 'streetlight',
  description: '',
  location: '',
  operationalStatus: 'operational',
  installationDate: '',
}

const EMPTY_INSPECTION = {
  inspectionDate: new Date().toISOString().slice(0, 10),
  condition: 'good',
  operationalStatus: 'operational',
  description: '',
  findings: '',
}

export function AdminInfrastructurePage() {
  const { user } = useAuth()
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')

  const [selectedAsset, setSelectedAsset] = useState(null)
  const [qrPngUrl, setQrPngUrl] = useState('')
  const [inspections, setInspections] = useState([])

  const [assetForm, setAssetForm] = useState(EMPTY_ASSET)
  const [inspForm, setInspForm] = useState(EMPTY_INSPECTION)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const unsub = subscribeInfrastructureAssets(
      (data) => {
        setAssets(data)
        setLoading(false)
      },
      (err) => {
        console.error('Failed to load assets:', err)
        toast.error('Failed to load infrastructure assets.')
        setLoading(false)
      }
    )
    return unsub
  }, [])

  useEffect(() => {
    if (!selectedAsset?.id) {
      setQrPngUrl('')
      setInspections([])
      return
    }
    generateQrPngDataUrl(selectedAsset.assetCode)
      .then(setQrPngUrl)
      .catch(() => setQrPngUrl(''))

    return subscribeAssetInspections(
      selectedAsset.id,
      setInspections,
      (err) => console.error('Failed to load inspections:', err)
    )
  }, [selectedAsset?.id, selectedAsset?.assetCode, selectedAsset?.qrCodeId])

  const filteredAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return assets.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false
      if (!q) return true
      return [a.assetCode, a.name, a.location]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [assets, searchTerm, categoryFilter])

  const kpis = useMemo(() => {
    const activeQr = assets.filter((a) => a.qrCodeStatus === 'active').length
    const deactivatedQr = assets.filter((a) => a.qrCodeStatus === 'deactivated').length
    const needsMaint = assets.filter(
      (a) => a.operationalStatus === 'needs_maintenance' || a.operationalStatus === 'out_of_service'
    ).length
    return { total: assets.length, activeQr, deactivatedQr, needsMaint }
  }, [assets])

  const handleCreateAsset = async (e) => {
    e.preventDefault()
    try {
      setSubmitting(true)
      const created = await createInfrastructureAsset(assetForm, user)
      toast.success(`Asset ${created.assetCode} registered with QR identity.`)
      setAssetForm(EMPTY_ASSET)
      setSelectedAsset(created)
    } catch (err) {
      toast.error(err.message || 'Failed to register asset.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDownloadSvg = async () => {
    if (!selectedAsset) return
    const svg = await generateQrSvgString(selectedAsset.assetCode)
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${selectedAsset.assetCode}-qr.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleDownloadPng = () => {
    if (!selectedAsset || !qrPngUrl) return
    const link = document.createElement('a')
    link.href = qrPngUrl
    link.download = `${selectedAsset.assetCode}-qr.png`
    link.click()
  }

  const handleRegenerateQr = async () => {
    if (!selectedAsset) return
    if (!window.confirm(`Regenerate QR identifier for ${selectedAsset.assetCode}?`)) return
    try {
      const newQrId = await regenerateAssetQrCode(selectedAsset.id, user)
      toast.success('QR identifier regenerated.')
      setSelectedAsset((prev) => (prev ? { ...prev, qrCodeId: newQrId, qrCodeStatus: 'active' } : null))
    } catch (err) {
      toast.error(err.message || 'Failed to regenerate QR code.')
    }
  }

  const handleToggleQrStatus = async () => {
    if (!selectedAsset) return
    const next = selectedAsset.qrCodeStatus === 'deactivated' ? 'active' : 'deactivated'
    try {
      await setAssetQrStatus(selectedAsset.id, next, user)
      toast.success(`QR code ${next === 'active' ? 'activated' : 'deactivated'}.`)
      setSelectedAsset((prev) => (prev ? { ...prev, qrCodeStatus: next } : null))
    } catch (err) {
      toast.error(err.message || 'Failed to update QR status.')
    }
  }

  const handleCreateInspection = async (e) => {
    e.preventDefault()
    if (!selectedAsset) return
    try {
      setSubmitting(true)
      await createAssetInspection({ ...inspForm, assetId: selectedAsset.id }, user)
      toast.success('Inspection record added.')
      setInspForm(EMPTY_INSPECTION)
    } catch (err) {
      toast.error(err.message || 'Failed to add inspection record.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
          <QrCode className="h-6 w-6 text-primary-600" />
          Infrastructure QR Identity &amp; Inspections
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Manage municipal asset QR identities, printable labels, and transparent verified inspection histories.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Assets', value: kpis.total, color: 'text-gray-900 dark:text-white' },
          { label: 'Active QR Identities', value: kpis.activeQr, color: 'text-emerald-600' },
          { label: 'Needs Maintenance', value: kpis.needsMaint, color: 'text-amber-600' },
          { label: 'Deactivated QRs', value: kpis.deactivatedQr, color: 'text-gray-500' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs font-medium text-gray-500">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-bold ${kpi.color}`}>{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left: Register Asset + Asset List */}
        <div className="space-y-4 lg:col-span-2">
          <form
            onSubmit={handleCreateAsset}
            className="grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 dark:border-gray-800 dark:bg-gray-900"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 sm:col-span-2 dark:text-white">
              <Plus className="h-4 w-4" /> Register New Infrastructure Asset
            </h2>
            <input
              type="text"
              required
              placeholder="Asset name (e.g., Streetlight Pole #42)"
              value={assetForm.name}
              onChange={(e) => setAssetForm((f) => ({ ...f, name: e.target.value }))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <select
              value={assetForm.category}
              onChange={(e) => setAssetForm((f) => ({ ...f, category: e.target.value }))}
              className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              {INFRASTRUCTURE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Location / Landmark"
              value={assetForm.location}
              onChange={(e) => setAssetForm((f) => ({ ...f, location: e.target.value }))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <select
              value={assetForm.operationalStatus}
              onChange={(e) => setAssetForm((f) => ({ ...f, operationalStatus: e.target.value }))}
              className="rounded-lg border border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              {OPERATIONAL_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50 sm:col-span-2"
            >
              {submitting ? 'Registering...' : 'Register Asset & Generate QR'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by asset code, name, or location..."
                className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              {INFRASTRUCTURE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Asset</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Category</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">Status</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300">QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500">
                      No infrastructure assets found.
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((a) => {
                    const op = OPERATIONAL_STATUS_MAP[a.operationalStatus] || OPERATIONAL_STATUS_MAP.operational
                    return (
                      <tr
                        key={a.id}
                        onClick={() => setSelectedAsset(a)}
                        className={`cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/40 ${
                          selectedAsset?.id === a.id ? 'bg-primary-50/60 dark:bg-primary-950/30' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 dark:text-white">{a.name}</p>
                          <p className="text-xs text-gray-500">{a.assetCode} {a.location ? `• ${a.location}` : ''}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">{INFRASTRUCTURE_CATEGORY_MAP[a.category]?.label || a.category}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${op.badgeClass}`}>
                            {op.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize">{a.qrCodeStatus}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: QR Preview & Inspections */}
        <div className="space-y-4">
          {!selectedAsset ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              Select an asset to manage its QR code and inspection history.
            </div>
          ) : (
            <>
              <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-center dark:border-gray-800 dark:bg-gray-900">
                <h3 className="font-semibold text-gray-900 dark:text-white">{selectedAsset.name}</h3>
                <p className="text-xs text-gray-500">{selectedAsset.assetCode} &bull; {selectedAsset.qrCodeId}</p>
                {qrPngUrl && (
                  <img
                    src={qrPngUrl}
                    alt={`QR Code for ${selectedAsset.assetCode}`}
                    className="mx-auto h-44 w-44 rounded-lg border border-gray-200 bg-white p-2"
                  />
                )}
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700"
                  >
                    <Download className="h-3.5 w-3.5" /> PNG
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-gray-700"
                  >
                    <Download className="h-3.5 w-3.5" /> SVG
                  </button>
                  <a
                    href={buildPublicAssetUrl(selectedAsset.assetCode)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-primary-300 px-2.5 py-1.5 text-xs font-medium text-primary-700 hover:bg-primary-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Public Page
                  </a>
                </div>
                <div className="flex justify-center gap-2 border-t border-gray-100 pt-2 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={handleRegenerateQr}
                    className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleQrStatus}
                    className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline dark:text-red-400"
                  >
                    <ShieldOff className="h-3.5 w-3.5" />
                    {selectedAsset.qrCodeStatus === 'deactivated' ? 'Reactivate' : 'Deactivate'}
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
                  <ClipboardCheck className="h-4 w-4 text-emerald-600" /> Record Inspection
                </h3>
                <form onSubmit={handleCreateInspection} className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={inspForm.inspectionDate}
                      onChange={(e) => setInspForm((f) => ({ ...f, inspectionDate: e.target.value }))}
                      className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                    <select
                      value={inspForm.condition}
                      onChange={(e) => setInspForm((f) => ({ ...f, condition: e.target.value }))}
                      className="rounded-lg border border-gray-300 px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    >
                      {INSPECTION_CONDITIONS.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Inspection findings & notes"
                    value={inspForm.findings}
                    onChange={(e) => setInspForm((f) => ({ ...f, findings: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Save Inspection Record
                  </button>
                </form>

                <div className="max-h-48 space-y-2 overflow-y-auto border-t border-gray-100 pt-2 dark:border-gray-800">
                  {inspections.map((insp) => {
                    const ver = INSPECTION_VERIFICATION_MAP[insp.verificationStatus] || INSPECTION_VERIFICATION_MAP.pending
                    return (
                      <div key={insp.id} className="rounded border border-gray-100 p-2 text-xs dark:border-gray-800">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{insp.inspectionDate} • {INSPECTION_CONDITION_MAP[insp.condition]?.label}</span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${ver.badgeClass}`}>
                            {ver.label}
                          </span>
                        </div>
                        {insp.findings && <p className="mt-1 text-gray-600 dark:text-gray-400">{insp.findings}</p>}
                        {insp.verificationStatus === 'pending' && (
                          <button
                            type="button"
                            onClick={() => updateInspectionVerification(insp.id, 'verified', user)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Verify Now
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
