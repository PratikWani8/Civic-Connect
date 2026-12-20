import { useState, useEffect, useMemo } from 'react'
import { Building2, GitBranch, ArrowLeftRight, CalendarClock, Plus, Archive, Search, Trash2, Check, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/hooks/useAuth'
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  filterAssets,
  summarizeAssetLifecycle,
} from '@/utils/municipalAssets'
import { DEPENDENCY_TYPES } from '@/utils/dependencyGraph'
import { HANDOVER_STATUSES } from '@/utils/shiftHandover'
import { generateMaintenanceRecommendations } from '@/utils/preventiveMaintenance'
import {
  createMunicipalAsset,
  archiveMunicipalAsset,
  subscribeMunicipalAssets,
} from '@/firebase/municipalAssets'
import {
  addComplaintDependency,
  removeComplaintDependency,
  subscribeComplaintDependencies,
} from '@/firebase/complaintDependencies'
import {
  createShiftHandover,
  respondToShiftHandover,
  subscribeShiftHandovers,
} from '@/firebase/shiftHandovers'
import {
  createMaintenanceSchedule,
  generateMaintenanceWorkOrder,
  subscribeMaintenanceSchedules,
} from '@/firebase/preventiveMaintenance'

const TABS = [
  { id: 'assets', label: 'Asset Registry', icon: Building2 },
  { id: 'dependencies', label: 'Dependencies', icon: GitBranch },
  { id: 'handovers', label: 'Shift Handovers', icon: ArrowLeftRight },
  { id: 'maintenance', label: 'Preventive Maintenance', icon: CalendarClock },
]

export function AdminAssetsPage() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('assets')
  const [assets, setAssets] = useState([])
  const [dependencies, setDependencies] = useState([])
  const [handovers, setHandovers] = useState([])
  const [schedules, setSchedules] = useState([])

  const [assetSearch, setAssetSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [newAsset, setNewAsset] = useState({
    name: '',
    category: ASSET_CATEGORIES[0],
    wardId: '',
    department: '',
    condition: 'Good',
  })

  const [newDep, setNewDep] = useState({
    sourceId: '',
    targetId: '',
    type: DEPENDENCY_TYPES.DEPENDS_ON,
    note: '',
  })

  const [newHandover, setNewHandover] = useState({
    outgoingOfficerId: '',
    receivingOfficerId: '',
    workOrderIdsText: '',
    progressSummary: '',
    pendingResponsibilities: '',
  })

  useEffect(() => {
    const u1 = subscribeMunicipalAssets(setAssets, () => {})
    const u2 = subscribeComplaintDependencies(setDependencies, () => {})
    const u3 = subscribeShiftHandovers(setHandovers, () => {})
    const u4 = subscribeMaintenanceSchedules(setSchedules, () => {})
    return () => {
      u1?.()
      u2?.()
      u3?.()
      u4?.()
    }
  }, [])

  const filteredAssets = useMemo(
    () => filterAssets(assets, { search: assetSearch, category: categoryFilter }),
    [assets, assetSearch, categoryFilter]
  )

  const recommendations = useMemo(
    () => generateMaintenanceRecommendations(assets),
    [assets]
  )

  const handleCreateAsset = async (e) => {
    e.preventDefault()
    try {
      await createMunicipalAsset(newAsset, user?.uid)
      toast.success('Municipal asset created')
      setNewAsset({ name: '', category: ASSET_CATEGORIES[0], wardId: '', department: '', condition: 'Good' })
    } catch (err) {
      toast.error(err.message || 'Failed to create asset')
    }
  }

  const handleArchiveAsset = async (assetId) => {
    try {
      await archiveMunicipalAsset(assetId, user?.uid)
      toast.success('Asset archived')
    } catch (err) {
      toast.error(err.message || 'Failed to archive asset')
    }
  }

  const handleAddDependency = async (e) => {
    e.preventDefault()
    try {
      await addComplaintDependency(newDep, user?.uid)
      toast.success('Dependency added')
      setNewDep({ sourceId: '', targetId: '', type: DEPENDENCY_TYPES.DEPENDS_ON, note: '' })
    } catch (err) {
      toast.error(err.message || 'Failed to add dependency')
    }
  }

  const handleRemoveDependency = async (dep) => {
    try {
      await removeComplaintDependency(dep.id, dep.sourceId, user?.uid)
      toast.success('Dependency removed')
    } catch (err) {
      toast.error(err.message || 'Failed to remove dependency')
    }
  }

  const handleCreateHandover = async (e) => {
    e.preventDefault()
    try {
      const workOrderIds = newHandover.workOrderIdsText
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
      await createShiftHandover({
        outgoingOfficerId: newHandover.outgoingOfficerId.trim(),
        receivingOfficerId: newHandover.receivingOfficerId.trim(),
        workOrderIds,
        progressSummary: newHandover.progressSummary,
        pendingResponsibilities: newHandover.pendingResponsibilities,
      })
      toast.success('Shift handover created')
      setNewHandover({
        outgoingOfficerId: '',
        receivingOfficerId: '',
        workOrderIdsText: '',
        progressSummary: '',
        pendingResponsibilities: '',
      })
    } catch (err) {
      toast.error(err.message || 'Failed to create handover')
    }
  }

  const handleHandoverDecision = async (handoverId, decision) => {
    try {
      await respondToShiftHandover(handoverId, decision, { actorUid: user?.uid })
      toast.success(`Handover ${decision}`)
    } catch (err) {
      toast.error(err.message || 'Failed to update handover')
    }
  }

  const handleScheduleFromRec = async (rec) => {
    try {
      await createMaintenanceSchedule(
        {
          assetId: rec.assetId,
          assetName: rec.assetName,
          category: rec.category,
          intervalDays: rec.intervalDays,
          nextDueDate: rec.suggestedDueDate,
          priority: rec.priority,
          notes: rec.reasons.join('; '),
        },
        user?.uid
      )
      toast.success('Maintenance schedule created')
    } catch (err) {
      toast.error(err.message || 'Failed to create schedule')
    }
  }

  const handleGenerateWorkOrder = async (schedule) => {
    try {
      const res = await generateMaintenanceWorkOrder(schedule, user?.uid)
      toast.success(res.duplicate ? 'Work order already exists for this due date' : 'Maintenance work order generated')
    } catch (err) {
      toast.error(err.message || 'Failed to generate work order')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Municipal Asset Lifecycle"
        description="Manage infrastructure assets, complaint dependencies, officer shift handovers, and preventive maintenance."
      />

      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <Button
              key={tab.id}
              type="button"
              variant={active ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab(tab.id)}
              className="gap-2"
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </Button>
          )
        })}
      </div>

      {activeTab === 'assets' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Register Municipal Asset</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateAsset} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <Label htmlFor="asset-name">Asset Name</Label>
                  <Input
                    id="asset-name"
                    value={newAsset.name}
                    onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
                    placeholder="MG Road Streetlight #12"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="asset-category">Category</Label>
                  <select
                    id="asset-category"
                    value={newAsset.category}
                    onChange={(e) => setNewAsset({ ...newAsset, category: e.target.value })}
                    className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="asset-ward">Ward</Label>
                  <Input
                    id="asset-ward"
                    value={newAsset.wardId}
                    onChange={(e) => setNewAsset({ ...newAsset, wardId: e.target.value })}
                    placeholder="WARD-01"
                  />
                </div>
                <div>
                  <Label htmlFor="asset-condition">Condition</Label>
                  <select
                    id="asset-condition"
                    value={newAsset.condition}
                    onChange={(e) => setNewAsset({ ...newAsset, condition: e.target.value })}
                    className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                  >
                    {ASSET_CONDITIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <Button type="submit" className="w-full gap-2">
                    <Plus className="h-4 w-4" />
                    Add Asset
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <Input
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Search by asset ID, name, ward, or department..."
                className="pl-9"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
            >
              <option value="All">All Categories</option>
              {ASSET_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredAssets.map((asset) => {
              const summary = summarizeAssetLifecycle(asset)
              return (
                <Card key={asset.id}>
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs text-primary-600 dark:text-primary-400">{asset.assetId}</p>
                        <p className="font-medium text-sm text-gray-900 dark:text-white">{asset.name}</p>
                      </div>
                      <Badge variant={asset.status === 'Archived' ? 'secondary' : 'outline'}>{asset.status}</Badge>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {asset.category} · {asset.wardName || asset.wardId || 'Unassigned ward'} · Condition: {asset.condition}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Complaints: {summary.complaintCount} · Repairs: {summary.repairCount}
                    </p>
                    {asset.status !== 'Archived' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleArchiveAsset(asset.id)}
                        className="gap-1 text-xs"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )
            })}
            {filteredAssets.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400">No municipal assets found.</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'dependencies' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Directed Dependency</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddDependency} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Input
                  value={newDep.sourceId}
                  onChange={(e) => setNewDep({ ...newDep, sourceId: e.target.value })}
                  placeholder="Source ID"
                  required
                />
                <select
                  value={newDep.type}
                  onChange={(e) => setNewDep({ ...newDep, type: e.target.value })}
                  className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value={DEPENDENCY_TYPES.DEPENDS_ON}>Depends on</option>
                  <option value={DEPENDENCY_TYPES.BLOCKS}>Blocks</option>
                  <option value={DEPENDENCY_TYPES.RELATED_TO}>Related to</option>
                </select>
                <Input
                  value={newDep.targetId}
                  onChange={(e) => setNewDep({ ...newDep, targetId: e.target.value })}
                  placeholder="Target ID"
                  required
                />
                <Input
                  value={newDep.note}
                  onChange={(e) => setNewDep({ ...newDep, note: e.target.value })}
                  placeholder="Note (optional)"
                />
                <Button type="submit">Add Link</Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {dependencies.map((dep) => (
              <Card key={dep.id}>
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="text-sm">
                    <span className="font-mono">{dep.sourceId}</span>{' '}
                    <Badge variant="outline">{dep.type}</Badge>{' '}
                    <span className="font-mono">{dep.targetId}</span>
                    {dep.note && <p className="text-xs text-gray-500 mt-1">{dep.note}</p>}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => handleRemoveDependency(dep)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
            {dependencies.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400">No dependencies defined yet.</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'handovers' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create Shift Handover</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateHandover} className="grid gap-4 sm:grid-cols-2">
                <Input
                  value={newHandover.outgoingOfficerId}
                  onChange={(e) => setNewHandover({ ...newHandover, outgoingOfficerId: e.target.value })}
                  placeholder="Outgoing Officer UID"
                  required
                />
                <Input
                  value={newHandover.receivingOfficerId}
                  onChange={(e) => setNewHandover({ ...newHandover, receivingOfficerId: e.target.value })}
                  placeholder="Receiving Officer UID"
                  required
                />
                <Input
                  value={newHandover.workOrderIdsText}
                  onChange={(e) => setNewHandover({ ...newHandover, workOrderIdsText: e.target.value })}
                  placeholder="Work Order IDs (comma-separated)"
                  required
                />
                <Input
                  value={newHandover.progressSummary}
                  onChange={(e) => setNewHandover({ ...newHandover, progressSummary: e.target.value })}
                  placeholder="Progress summary"
                  required
                />
                <Input
                  value={newHandover.pendingResponsibilities}
                  onChange={(e) => setNewHandover({ ...newHandover, pendingResponsibilities: e.target.value })}
                  placeholder="Pending responsibilities"
                />
                <Button type="submit">Submit Handover</Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {handovers.map((h) => (
              <Card key={h.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{h.outgoingOfficerId}</span>
                      <span>→</span>
                      <span className="font-mono text-xs">{h.receivingOfficerId}</span>
                      <Badge variant="outline">{h.status}</Badge>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-400">{h.progressSummary}</p>
                  </div>
                  {h.status === HANDOVER_STATUSES.PENDING && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleHandoverDecision(h.id, HANDOVER_STATUSES.ACCEPTED)} className="gap-1">
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleHandoverDecision(h.id, HANDOVER_STATUSES.REJECTED)} className="gap-1">
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'maintenance' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recommended Preventive Maintenance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {recommendations.map((rec) => (
                <div key={rec.assetId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-800 p-3">
                  <div>
                    <p className="text-sm font-medium">{rec.assetName} <span className="font-mono text-xs text-gray-500">({rec.assetCode})</span></p>
                    <p className="text-xs text-gray-500">{rec.reasons.join(' · ')}</p>
                  </div>
                  <Button size="sm" onClick={() => handleScheduleFromRec(rec)}>Create Schedule</Button>
                </div>
              ))}
              {recommendations.length === 0 && (
                <p className="text-sm text-gray-500 dark:text-gray-400">No assets currently require preventive maintenance.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Maintenance Schedules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {schedules.map((s) => (
                <div key={s.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-800 p-3">
                  <div>
                    <p className="text-sm font-medium">{s.assetName || s.assetId}</p>
                    <p className="text-xs text-gray-500">Every {s.intervalDays}d · Next due: {s.nextDueDate}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => handleGenerateWorkOrder(s)}>
                    Generate Work Order
                  </Button>
                </div>
              ))}
              {schedules.length === 0 && (
                <p className="text-sm text-gray-500 dark:text-gray-400">No maintenance schedules configured yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
