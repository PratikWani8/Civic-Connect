import { matchesComplaintSearch } from './complaintSearch'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Flag,
  LoaderCircle,
  Search,
  Share2,
  Wrench,
  X,
} from 'lucide-react'
import { doc, getDoc } from 'firebase/firestore'
import toast from 'react-hot-toast'
import { db } from '@/firebase/services'
import { useAuth } from '@/hooks/useAuth'
import { getDisplayId } from '@/firebase/complaintId'
import {
  fetchAllReportsForExport,
  fetchAllReportsForSearch,
  REPORTS_PAGE_SIZE,
  subscribeToReportsPage,
} from '@/firebase/adminReportsQuery'
import { exportComplaintsToCSV, formatReportDate } from '@/utils/csvExporter'
import { PageHeader } from '@/components/common/PageHeader'
import { ComplaintCardSkeleton } from '@/components/common/ComplaintCardSkeleton'
import { ConnectionErrorBanner } from '@/components/common/ConnectionErrorBanner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  dispatchWorkerWithOtp,
  buildWorkerPortalUrl,
  buildWhatsAppShareUrl,
} from '@/firebase/workerOtpDispatch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SlaBadge } from '@/components/common/SlaBadge'
import { formatCompactSlaCountdown } from '@/config/slaRules'
import { SlaEscalationBanner } from '@/components/admin/SlaEscalationBanner'
import { DepartmentCsatWidget } from '@/components/admin/DepartmentCsatWidget'
import { DepartmentScorecard } from '@/components/admin/DepartmentScorecard'
import { DepartmentCrest, CategoryAvatar } from '@/components/common/DepartmentCrest'
import { getSlaTargetDate, isSlaBreached } from '@/utils/sla'
import { BulkActionsToolbar } from '@/components/admin/BulkActionsToolbar'
import { useLanguage } from '@/contexts/LanguageContext'
import { WARD_BOUNDARIES_GEOJSON, getAllZones } from '@/utils/wardBoundaries'

const statusVariant = {
  Pending: 'destructive',
  'In Progress': 'warning',
  Resolved: 'success',
  Rejected: 'secondary',
  Reopened: 'warning',
  'Pending Verification': 'warning',
  Disputed: 'destructive',
  'Merged - Duplicate': 'secondary',
}

const statusTranslationKeys = {
  Pending: 'statusPending',
  'In Progress': 'statusInProgress',
  Resolved: 'statusResolved',
  Rejected: 'statusRejected',
  Reopened: 'statusReopened',
  'Pending Verification': 'statusPendingVerification',
  Disputed: 'statusDisputed',
  'Merged - Duplicate': 'statusMerged',
}

const departmentTranslationKeys = {
  Roads: 'departmentRoads',
  Sanitation: 'departmentSanitation',
  Electricity: 'departmentElectricity',
  Water: 'departmentWater',
  'Public Safety': 'departmentPublicSafety',
}

const categoryTranslationKeys = {
  'Potholes & Road Damage': 'categoryRoadDamage',
  'Streetlight Issues': 'categoryStreetlightIssues',
  'Water Leakage': 'categoryWaterLeakage',
  'Garbage & Sanitation': 'categoryGarbageSanitation',
  'Noise Pollution': 'categoryNoisePollution',
  'Illegal Construction': 'categoryIllegalConstruction',
  'Traffic Issues': 'categoryTrafficIssues',
  Other: 'categoryOther',
}

const allCategories = [
  'Potholes & Road Damage',
  'Streetlight Issues',
  'Water Leakage',
  'Garbage & Sanitation',
  'Noise Pollution',
  'Illegal Construction',
  'Traffic Issues',
  'Other',
]

const allDepartments = [
  'Roads',
  'Sanitation',
  'Electricity',
  'Water',
  'Public Safety',
]

function HighlightMatch({ text, query }) {
  if (!text) return null
  if (!query?.trim()) return text

  const escapedQuery = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = String(text).split(new RegExp(`(${escapedQuery})`, 'gi'))

  return (
    <>
      {parts.map((part, index) =>
        part.toLowerCase() === query.trim().toLowerCase() ? (
          <mark
            key={index}
            className="rounded bg-yellow-200 text-gray-900 dark:bg-yellow-700 dark:text-white"
          >
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  )
}

export function AdminReportsPage() {
  const { t, language } = useLanguage()

  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [pageIndex, setPageIndex] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [exportingCsv, setExportingCsv] = useState(false)
  const searchInputRef = useRef(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [dispatchTarget, setDispatchTarget] = useState(null)
  const [workerName, setWorkerName] = useState('')
  const [workerPhone, setWorkerPhone] = useState('')
  const [dispatchingWorker, setDispatchingWorker] = useState(false)
  const [dispatchResult, setDispatchResult] = useState(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
    }, 200)

    return () => clearTimeout(timer)
  }, [searchQuery])

  const [statusFilter, setStatusFilter] = useState('all')
  const [slaFilter, setSlaFilter] = useState('all')
  const [showUrgentOnly, setShowUrgentOnly] = useState(false)
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [wardFilter, setWardFilter] = useState('all')
  const [zoneFilter, setZoneFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [exportingPdf, setExportingPdf] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const selectAllRef = useRef(null)
  const { user } = useAuth()
  const [userCache, setUserCache] = useState({})
  const cacheRef = useRef({})
  const pageCursorsRef = useRef([null])
  const lastCursorRef = useRef(null)
  const navigate = useNavigate()

  const fetchUsers = async (list) => {
    const uids = [...new Set(list.map((c) => c.reportedBy).filter(Boolean))]
    const cache = { ...cacheRef.current }
    const uncachedUids = uids.filter((uid) => !cache[uid])
    if (uncachedUids.length === 0) return cache

    let changed = false
    const CHUNK_SIZE = 25
    for (let i = 0; i < uncachedUids.length; i += CHUNK_SIZE) {
      const chunk = uncachedUids.slice(i, i + CHUNK_SIZE)
      await Promise.all(
        chunk.map(async (uid) => {
          changed = true
          try {
            const snap = await getDoc(doc(db, 'users', uid))
            cache[uid] = snap.exists()
              ? snap.data()
              : { name: 'Unknown User', email: null }
          } catch {
            cache[uid] = { name: 'Unknown User', email: null }
          }
        })
      )
    }
    if (changed) {
      cacheRef.current = cache
      setUserCache({ ...cache })
    }

    return cache
  }

  const serverFilters = useMemo(
    () => ({
      status: statusFilter,
      department: departmentFilter,
      category: categoryFilter,
      dateFrom,
      dateTo,
    }),
    [statusFilter, departmentFilter, categoryFilter, dateFrom, dateTo]
  )

  const resetPagination = () => {
    pageCursorsRef.current = [null]
    lastCursorRef.current = null
    setPageIndex(0)
    setHasMore(false)
    setSelectedIds([])
  }

  const changeFilter = (setter) => (value) => {
    setter(value)
    resetPagination()
  }

  const clearAllFilters = () => {
    setStatusFilter('all')
    setSlaFilter('all')
    setShowUrgentOnly(false)
    setDepartmentFilter('all')
    setCategoryFilter('all')
    setWardFilter('all')
    setZoneFilter('all')
    setDateFrom('')
    setDateTo('')
    setSearchQuery('')
    setDebouncedSearch('')
    setShowSuggestions(false)
    resetPagination()
  }

  const activeFilters = [
    ...(searchQuery.trim() ? [{ key: 'search', label: `Search: ${searchQuery.trim()}` }] : []),
    ...(statusFilter !== 'all' ? [{ key: 'status', label: `Status: ${statusFilter}` }] : []),
    ...(departmentFilter !== 'all' ? [{ key: 'department', label: `Department: ${departmentFilter}` }] : []),
    ...(categoryFilter !== 'all' ? [{ key: 'category', label: `Category: ${categoryFilter}` }] : []),
    ...(slaFilter !== 'all' ? [{ key: 'sla', label: `SLA: ${slaFilter}` }] : []),
    ...(wardFilter !== 'all' ? [{ key: 'ward', label: `Ward: ${wardFilter}` }] : []),
    ...(zoneFilter !== 'all' ? [{ key: 'zone', label: `Zone: ${zoneFilter}` }] : []),
    ...(showUrgentOnly ? [{ key: 'urgent', label: 'Urgent only' }] : []),
    ...(dateFrom ? [{ key: 'dateFrom', label: `From: ${dateFrom}` }] : []),
    ...(dateTo ? [{ key: 'dateTo', label: `To: ${dateTo}` }] : []),
  ]

  const removeActiveFilter = (key) => {
    const setters = {
      status: () => setStatusFilter('all'),
      department: () => setDepartmentFilter('all'),
      category: () => setCategoryFilter('all'),
      sla: () => setSlaFilter('all'),
      ward: () => setWardFilter('all'),
      zone: () => setZoneFilter('all'),
      urgent: () => setShowUrgentOnly(false),
      dateFrom: () => setDateFrom(''),
      dateTo: () => setDateTo(''),
      search: () => {
        setSearchQuery('')
        setDebouncedSearch('')
        setShowSuggestions(false)
      },
    }

    setters[key]?.()
    resetPagination()
  }

  useEffect(() => {
    if (!debouncedSearch) return undefined

    let cancelled = false
    setLoading(true)
    setLoadError(false)
    setPageIndex(0)

    Promise.resolve(fetchAllReportsForSearch(serverFilters))
      .then(async (result) => {
        if (cancelled) return
        const safeDocs = Array.isArray(result) ? result : (result?.docs || [])
        if (result?.truncated) {
          toast(`Search results capped at ${safeDocs.length} reports for performance.`)
        }
        setComplaints(safeDocs)
        setHasMore(false)
        setLoadError(false)
        setLoading(false)
        await fetchUsers(safeDocs)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('AdminReports search error:', err)
        setLoadError(true)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [serverFilters, reloadKey, debouncedSearch])

  useEffect(() => {
    if (debouncedSearch) return undefined

    let cancelled = false
    setLoading(true)
    setLoadError(false)

    const unsub = subscribeToReportsPage(
      {
        status: statusFilter,
        department: departmentFilter,
        category: categoryFilter,
        dateFrom,
        dateTo,
        cursor: pageCursorsRef.current[pageIndex] ?? null,
      },
      {
        onPage: ({ docs, cursor, hasMore: more }) => {
          if (cancelled) return

          lastCursorRef.current = cursor
          setComplaints(docs)
          setHasMore(more)
          setLoadError(false)
          setLoading(false)
          fetchUsers(docs)
        },
        onOfflineEmpty: () => {
          if (cancelled) return

          if (!navigator.onLine) {
            setLoadError(true)
            setLoading(false)
          }
        },
        onError: (err) => {
          if (cancelled) return

          console.error('AdminReports Firestore error:', err)
          setLoadError(true)
          setLoading(false)
        },
      }
    )

    return () => {
      cancelled = true
      unsub()
    }
  }, [statusFilter, departmentFilter, categoryFilter, dateFrom, dateTo, pageIndex, reloadKey, debouncedSearch])

  const handleNextPage = () => {
    if (loading) return
    if (debouncedSearch) {
      if (!hasSearchNextPage) return
      setSelectedIds([])
      setPageIndex((index) => index + 1)
      return
    }
    if (!hasMore || !lastCursorRef.current) return
    pageCursorsRef.current = [...pageCursorsRef.current.slice(0, pageIndex + 1), lastCursorRef.current]
    setSelectedIds([])
    setPageIndex(pageIndex + 1)
  }

  const handlePreviousPage = () => {
    if (loading || pageIndex === 0) return

    setSelectedIds([])
    setPageIndex(pageIndex - 1)
  }

  const matchesClientFilters = (c, users) => {
    if (slaFilter === 'breached' && !isSlaBreached(c)) return false

    if (showUrgentOnly) {
      const targetDate = getSlaTargetDate(c.createdAt, c.category, c.department)

      if (!targetDate) return false

      const remainingMs = targetDate.getTime() - Date.now()
      if (remainingMs > 2 * 60 * 60 * 1000) return false
    }

    if (wardFilter !== 'all') {
      const complaintWard = (c.wardId || c.ward || '').toUpperCase()
      if (complaintWard !== wardFilter.toUpperCase()) return false
    }

    if (zoneFilter !== 'all') {
      const complaintZone = (c.zoneName || '').toLowerCase()
      if (complaintZone !== zoneFilter.toLowerCase()) return false
    }

    return matchesComplaintSearch(c, debouncedSearch, users[c.reportedBy])
  }

  const filtered = complaints
    .filter((c) => matchesClientFilters(c, userCache))
    .sort((a, b) => {
      const aEsc = a.isEscalated ? 1 : 0
      const bEsc = b.isEscalated ? 1 : 0
      if (aEsc !== bEsc) return bEsc - aEsc
      return 0
    })
  const visibleComplaints = debouncedSearch
    ? filtered.slice(pageIndex * REPORTS_PAGE_SIZE, (pageIndex + 1) * REPORTS_PAGE_SIZE)
    : filtered
  const hasSearchNextPage = debouncedSearch &&
    filtered.length > (pageIndex + 1) * REPORTS_PAGE_SIZE
  const canGoToNextPage = debouncedSearch ? hasSearchNextPage : hasMore

  const collectExportRows = async () => {
    const { docs, truncated } = await fetchAllReportsForExport(serverFilters)
    const users = debouncedSearch ? await fetchUsers(docs) : userCache

    if (truncated) {
      toast(
        t('reportsExportLimited').replace('{count}', String(docs.length))
      )
    }

    return docs.filter((c) => matchesClientFilters(c, users))
  }

  const handleExport = async () => {
    setExportingCsv(true)

    try {
      const rows = await collectExportRows()

      if (rows.length === 0) {
        toast(t('noReportsMatchFilters'))
        return
      }

      exportComplaintsToCSV(rows, language)

      toast.success(
        t(rows.length === 1 ? 'reportsExportedSingular' : 'reportsExported')
          .replace('{count}', String(rows.length))
      )
    } catch (err) {
      console.error('CSV export failed:', err)
      toast.error(t('reportsCsvExportError'))
    } finally {
      setExportingCsv(false)
    }
  }

  const handleExportPdf = async () => {
    setExportingPdf(true)

    try {
      await new Promise((resolve) => setTimeout(resolve, 0))

      const rows = await collectExportRows()

      if (rows.length === 0) {
        toast(t('noReportsMatchFilters'))
        return
      }

      const { downloadComplaintsPdf } = await import('@/utils/pdfReport')

      downloadComplaintsPdf({
        complaints: rows,
        filters: {
          status: statusFilter,
          department: departmentFilter,
          category: categoryFilter,
          sla: slaFilter,
          search: debouncedSearch,
          dateFrom,
          dateTo,
        },
        now: new Date(),
      })

      toast.success(
        t('reportsPdfExported').replace('{count}', String(rows.length))
      )
    } catch (err) {
      console.error('PDF export failed:', err)
      toast.error(t('reportsPdfExportError'))
    } finally {
      setExportingPdf(false)
    }
  }

  const isAllSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id))

  const isIndeterminate = useMemo(() => {
    const selectedCount = filtered.filter((c) => selectedIds.includes(c.id)).length
    return selectedCount > 0 && selectedCount < filtered.length
  }, [filtered, selectedIds])

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isIndeterminate
    }
  }, [isIndeterminate])

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const filteredIdSet = new Set(filtered.map((c) => c.id))
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)))
    } else {
      const ids = filtered.map((c) => c.id)
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])))
    }
  }

  const handleToggleSelect = (id, e) => {
    e.stopPropagation()

    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id]
    )
  }

  const suggestions = searchQuery.trim()
    ? complaints
        .filter((c) => {
          const q = searchQuery.trim().toLowerCase()

          return (
            getDisplayId(c).toLowerCase().includes(q) ||
            (c.title || '').toLowerCase().includes(q) ||
            (c.category || '').toLowerCase().includes(q)
          )
        })
        .slice(0, 5)
    : []

  return (
    <div>
      <PageHeader
        title={t('manageReports')}
        description={t('manageReportsDescription')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={handleExport}
              disabled={
                loading ||
                complaints.length === 0 ||
                exportingCsv ||
                exportingPdf
              }
              aria-busy={exportingCsv}
            >
              {exportingCsv ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Download />
              )}
              {t('exportToCsv')}
            </Button>

            <Button
              variant="outline"
              onClick={handleExportPdf}
              disabled={
                loading ||
                complaints.length === 0 ||
                exportingPdf ||
                exportingCsv
              }
              aria-busy={exportingPdf}
            >
              {exportingPdf ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <FileText />
              )}
              {exportingPdf ? t('generatingPdf') : t('exportPdf')}
            </Button>
          </div>
        }
      />

      <SlaEscalationBanner
        complaints={complaints}
        onShowUrgentTickets={() => setShowUrgentOnly(true)}
      />

      <DepartmentScorecard
        complaints={complaints}
        onSelectDepartment={(dept) => {
          setDepartmentFilter(dept)
          setPageIndex(0)
        }}
      />

      <DepartmentCsatWidget
        complaints={complaints}
        onSelectDepartment={(dept) => {
          setDepartmentFilter(dept)
          setPageIndex(0)
        }}
      />

      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />

          <Input
            ref={searchInputRef}
            className="pl-9 pr-9"
            placeholder={t('adminReportsSearchPlaceholder')}
            value={searchQuery}
            role="combobox"
            aria-label={t('searchComplaints')}
            aria-expanded={showSuggestions && suggestions.length > 0}
            aria-autocomplete="list"
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setShowSuggestions(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShowSuggestions(false)
              if (e.key === 'Enter') setShowSuggestions(false)
            }}
          />

          {searchQuery && (
            <button
              type="button"
              aria-label={t('clearSearch')}
              onClick={() => {
                setSearchQuery('')
                setDebouncedSearch('')
                setShowSuggestions(false)
                searchInputRef.current?.focus()
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {showSuggestions && searchQuery.trim() && suggestions.length > 0 && (
            <div
              role="listbox"
              className="absolute z-50 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
            >
              {suggestions.map((complaint) => (
                <button
                  key={complaint.id}
                  type="button"
                  role="option"
                  aria-selected="false"
                  className="flex w-full flex-col items-start gap-1 px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
                  onClick={() => {
                    setSearchQuery(getDisplayId(complaint))
                    setShowSuggestions(false)
                  }}
                >
                  <span className="text-xs font-semibold text-primary-600">
                    <HighlightMatch
                      text={getDisplayId(complaint)}
                      query={searchQuery}
                    />
                  </span>

                  <span className="text-sm text-gray-800 dark:text-gray-200">
                    <HighlightMatch
                      text={complaint.title}
                      query={searchQuery}
                    />
                  </span>

                  <span className="text-xs text-gray-500">
                    <HighlightMatch
                      text={complaint.category}
                      query={searchQuery}
                    />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <Select
          value={statusFilter}
          onValueChange={changeFilter(setStatusFilter)}
        >
          <SelectTrigger className="w-36 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950">
            <SelectValue placeholder={t('allStatus')} />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">{t('allStatus')}</SelectItem>
            <SelectItem value="pending">{t('statusPending')}</SelectItem>
            <SelectItem value="in-progress">{t('statusInProgress')}</SelectItem>
            <SelectItem value="pending-verification">{t('statusPendingVerification')}</SelectItem>
            <SelectItem value="disputed">{t('statusDisputed')}</SelectItem>
            <SelectItem value="resolved">{t('statusResolved')}</SelectItem>
            <SelectItem value="rejected">{t('statusRejected')}</SelectItem>
            <SelectItem value="reopened">{t('statusReopened')}</SelectItem>
            <SelectItem value="merged - duplicate">{t('statusMerged')}</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={departmentFilter}
          onValueChange={changeFilter(setDepartmentFilter)}
        >
          <SelectTrigger className="w-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950">
            <SelectValue placeholder={t('allDepartments')} />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">{t('allDepartments')}</SelectItem>

            {allDepartments.map((department) => (
              <SelectItem key={department} value={department}>
                <div className="flex items-center gap-1.5">
                  <DepartmentCrest
                    department={department}
                    variant="avatar"
                    size="xs"
                  />
                  <span>
                    {t(departmentTranslationKeys[department] || department)}
                  </span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={categoryFilter}
          onValueChange={changeFilter(setCategoryFilter)}
        >
          <SelectTrigger className="w-48 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950">
            <SelectValue placeholder={t('allCategories')} />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">{t('allCategories')}</SelectItem>

            {allCategories.map((category) => (
              <SelectItem key={category} value={category}>
                {t(categoryTranslationKeys[category] || category)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          className="w-40"
          aria-label={t('fromDate')}
          value={dateFrom}
          max={dateTo || undefined}
          onChange={(e) => changeFilter(setDateFrom)(e.target.value)}
        />

        <Input
          type="date"
          className="w-40"
          aria-label={t('toDate')}
          value={dateTo}
          min={dateFrom || undefined}
          onChange={(e) => changeFilter(setDateTo)(e.target.value)}
        />

        <Select value={slaFilter} onValueChange={setSlaFilter}>
          <SelectTrigger className="w-36 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950">
            <SelectValue placeholder={t('allSla')} />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">{t('allSla')}</SelectItem>
            <SelectItem value="breached">{t('breachedSla')}</SelectItem>
          </SelectContent>
        </Select>

        {/* Municipal Ward Filter (Issue #251) */}
        <Select value={wardFilter} onValueChange={changeFilter(setWardFilter)}>
          <SelectTrigger className="w-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950" data-testid="ward-filter-select">
            <SelectValue placeholder={t('allWards') || 'All Wards'} />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">{t('allWards') || 'All Wards'}</SelectItem>
            {(WARD_BOUNDARIES_GEOJSON?.features || []).map((feature) => {
              const wid = feature.properties?.wardId || feature.id
              const wname = feature.properties?.wardName || wid
              return (
                <SelectItem key={wid} value={wid}>
                  {wid}: {wname}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>

        {/* Municipal Zone Filter (Issue #251) */}
        <Select value={zoneFilter} onValueChange={changeFilter(setZoneFilter)}>
          <SelectTrigger className="w-44 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950" data-testid="zone-filter-select">
            <SelectValue placeholder="All Zones" />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">All Zones</SelectItem>
            {getAllZones(WARD_BOUNDARIES_GEOJSON).map((zone) => (
              <SelectItem key={zone} value={zone}>
                {zone}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

      </div>

      {activeFilters.length > 0 && (
        <section
          aria-label="Active filters"
          data-testid="active-filters"
          className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
        >
          <span className="mr-1 text-sm font-medium text-gray-700 dark:text-gray-300">
            Active filters:
          </span>
          {activeFilters.map((filter) => (
            <Button
              key={filter.key}
              type="button"
              variant="secondary"
              size="sm"
              data-testid={`active-filter-${filter.key}`}
              aria-label={`Remove ${filter.label} filter`}
              onClick={() => removeActiveFilter(filter.key)}
              className="h-8 gap-1.5"
            >
              {filter.label}
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="clear-all-filters"
            onClick={clearAllFilters}
            className="h-8 text-destructive hover:text-destructive"
          >
            Clear all filters
          </Button>
        </section>
      )}

      {!loadError && !loading && filtered.length > 0 && (
        <div className="flex items-center justify-between px-1 py-2 mb-3 text-xs text-gray-500 border-b border-gray-100 dark:border-gray-800">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              aria-label={t('selectAllComplaints')}
              className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
              checked={isAllSelected}
              ref={selectAllRef}
              onChange={handleToggleSelectAll}
            />

            <span className="font-medium text-gray-700 dark:text-gray-300">
              {t('selectAllCount').replace('{count}', String(filtered.length))}
            </span>
          </label>

          {selectedIds.length > 0 && (
            <span className="font-medium text-primary-600 dark:text-primary-400">
              {t('selectedCount').replace('{count}', String(selectedIds.length))}
            </span>
          )}
        </div>
      )}

      {loadError ? (
        <ConnectionErrorBanner onRetry={() => setReloadKey((k) => k + 1)} />
      ) : loading ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          aria-busy="true"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <ComplaintCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Flag className="h-12 w-12 text-gray-300 dark:text-gray-600 mb-4" />

            <p className="text-sm font-medium text-gray-900 dark:text-white">
              {searchQuery ||
              statusFilter !== 'all' ||
              departmentFilter !== 'all' ||
              categoryFilter !== 'all' ||
              slaFilter !== 'all' ||
              wardFilter !== 'all' ||
              zoneFilter !== 'all' ||
              showUrgentOnly ||
              dateFrom ||
              dateTo
                ? t('noMatchingReportsFound')
                : t('noReportsFound')}
            </p>

            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t('reportsWillAppearHere')}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleComplaints.map((complaint) => {
            const reportedUser = userCache[complaint.reportedBy]
            const isSelected = selectedIds.includes(complaint.id)

            return (
              <Card
                key={complaint.id}
                className={`cursor-pointer hover:shadow-md transition-all ${
                  isSelected
                    ? 'border-primary-500 ring-2 ring-primary-500/20 bg-primary-50/20 dark:bg-primary-950/20'
                    : ''
                }`}
                onClick={() => navigate(`/admin/reports/${complaint.id}`)}
              >
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-start gap-2 mb-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        aria-label={t('selectComplaint').replace(
                          '{id}',
                          getDisplayId(complaint)
                        )}
                        className="h-4 w-4 mt-0.5 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer shrink-0"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleToggleSelect(complaint.id, e)}
                      />

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-mono text-primary-600 dark:text-primary-400 font-semibold mb-1">
                          <HighlightMatch
                            text={getDisplayId(complaint)}
                            query={debouncedSearch}
                          />
                        </p>

                        <h3 className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                          <HighlightMatch
                            text={complaint.title}
                            query={debouncedSearch}
                          />
                        </h3>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      {complaint.isEscalated && (
                        <Badge
                          variant="destructive"
                          data-testid="escalated-badge"
                          className="uppercase tracking-wider text-[10px] font-bold whitespace-nowrap"
                        >
                          Escalated
                        </Badge>
                      )}
                      {(() => {
                        const countdown = formatCompactSlaCountdown(complaint)
                        if (!countdown) return null
                        return (
                          <Badge
                            variant={countdown.overdue ? 'destructive' : 'warning'}
                            data-testid="sla-countdown-badge"
                            className="text-[11px] font-semibold whitespace-nowrap"
                          >
                            {countdown.text}
                          </Badge>
                        )
                      })()}
                      <SlaBadge
                        complaint={complaint}
                        className="whitespace-nowrap"
                      />

                      <Badge
                        variant={statusVariant[complaint.status] || 'default'}
                        className="capitalize whitespace-nowrap"
                      >
                        {t(statusTranslationKeys[complaint.status] || complaint.status)}
                      </Badge>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-gray-500 dark:text-gray-400">
                    <p>
                      <span className="font-medium text-gray-700 dark:text-gray-300">
                        {t('reportedBy')}:
                      </span>{' '}
                      {reportedUser?.name || t('unknownUser')}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <DepartmentCrest
                        department={complaint.department}
                        category={complaint.category}
                        size="xs"
                      />

                      {complaint.category && (
                        <CategoryAvatar
                          category={complaint.category}
                          size="xs"
                        />
                      )}
                    </div>

                    <p>
                      <span className="font-medium text-gray-700 dark:text-gray-300">
                        {t('departmentLabel')}:
                      </span>{' '}
                      {complaint.department
                        ? t(departmentTranslationKeys[complaint.department] || complaint.department)
                        : t('notAssigned')}
                    </p>

                    <p>
                      <span className="font-medium text-gray-700 dark:text-gray-300">
                        {t('categoryLabel')}:
                      </span>{' '}
                      <HighlightMatch
                        text={
                          complaint.category
                            ? t(categoryTranslationKeys[complaint.category] || complaint.category)
                            : '-'
                        }
                        query={debouncedSearch}
                      />
                    </p>

                    <p className="truncate">
                      <span className="font-medium text-gray-700 dark:text-gray-300">
                        {t('address')}:
                      </span>{' '}
                      {complaint.address}
                    </p>

                    {(complaint.wardId || complaint.ward) && (
                      <p>
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                          {t('ward') || 'Ward'}:
                        </span>{' '}
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                          {complaint.wardId || complaint.ward}
                        </Badge>
                        {complaint.zoneName && (
                          <span className="ml-1 text-[11px] text-gray-400">({complaint.zoneName})</span>
                        )}
                      </p>
                    )}

                    <p>
                      <span className="font-medium text-gray-700 dark:text-gray-300">
                        {t('date')}:
                      </span>{' '}
                      {formatReportDate(complaint.createdAt, language) || '-'}
                    </p>

                    {complaint.status !== 'Resolved' && complaint.status !== 'Rejected' && (
                      <div
                        className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 dark:border-gray-800"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`dispatch-worker-btn-${complaint.id}`}
                          className="h-7 text-xs gap-1"
                          onClick={() => {
                            setDispatchTarget(complaint)
                            setWorkerName(complaint.assignedWorker?.name || '')
                            setWorkerPhone(complaint.assignedWorker?.phone || '')
                            setDispatchResult(
                              complaint.workOrderToken
                                ? {
                                    workOrderToken: complaint.workOrderToken,
                                    completionOtp: complaint.completionOtp,
                                    workOrderUrl: buildWorkerPortalUrl({
                                      ticketId: complaint.id,
                                      workOrderToken: complaint.workOrderToken,
                                    }),
                                    whatsappUrl: buildWhatsAppShareUrl({
                                      phone: complaint.assignedWorker?.phone || '',
                                      complaintId: getDisplayId(complaint),
                                      title: complaint.title,
                                      address: complaint.address,
                                      workOrderUrl: buildWorkerPortalUrl({
                                        ticketId: complaint.id,
                                        workOrderToken: complaint.workOrderToken,
                                      }),
                                    }),
                                  }
                                : null
                            )
                          }}
                        >
                          <Wrench className="h-3 w-3" />
                          {complaint.workOrderToken ? 'Work Order' : 'Dispatch Worker'}
                        </Button>

                        {complaint.workOrderToken && (
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                            asChild
                          >
                            <a
                              href={buildWhatsAppShareUrl({
                                phone: complaint.assignedWorker?.phone || '',
                                complaintId: getDisplayId(complaint),
                                title: complaint.title,
                                address: complaint.address,
                                workOrderUrl: buildWorkerPortalUrl({
                                  ticketId: complaint.id,
                                  workOrderToken: complaint.workOrderToken,
                                }),
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Share2 className="h-3 w-3" /> Share via WhatsApp
                            </a>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {!loadError && (pageIndex > 0 || canGoToNextPage || complaints.length > 0) && (
        <nav
          aria-label={t('reportsPagination')}
          className="mt-6 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs text-gray-500 dark:text-gray-400" aria-live="polite">
            Page {pageIndex + 1}
            {!loading && ` · ${debouncedSearch ? filtered.length : complaints.length} report${(debouncedSearch ? filtered.length : complaints.length) === 1 ? '' : 's'}`}
          </p>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreviousPage}
              disabled={loading || pageIndex === 0}
              aria-label={t('previousPage')}
            >
              <ChevronLeft />
              {t('previous')}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleNextPage}
              disabled={loading || !canGoToNextPage}
              aria-label="Next page"
            >
              {t('next')}
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}

      <BulkActionsToolbar
        selectedIds={selectedIds}
        complaints={complaints}
        onClearSelection={() => setSelectedIds([])}
        onSelectionChange={setSelectedIds}
        actorUid={user?.uid}
      />

      <Dialog
        open={Boolean(dispatchTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDispatchTarget(null)
            setDispatchResult(null)
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Dispatch Field Worker &amp; Generate OTP</DialogTitle>
            <DialogDescription>
              Generates a tokenized mobile work-order link and 4-digit completion OTP for on-site verification.
            </DialogDescription>
          </DialogHeader>

          {dispatchTarget && (
            <div className="space-y-4">
              <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3 text-xs space-y-1">
                <p className="font-mono font-semibold text-gray-500">
                  {getDisplayId(dispatchTarget)}
                </p>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {dispatchTarget.title}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dispatch-worker-name" className="text-xs">
                  Technician Name
                </Label>
                <Input
                  id="dispatch-worker-name"
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="dispatch-worker-phone" className="text-xs">
                  Technician WhatsApp Phone (10-digit or +91...)
                </Label>
                <Input
                  id="dispatch-worker-phone"
                  value={workerPhone}
                  onChange={(e) => setWorkerPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                />
              </div>

              <Button
                type="button"
                disabled={dispatchingWorker}
                className="w-full"
                onClick={async () => {
                  if (!workerName.trim() || !workerPhone.trim()) {
                    toast.error('Please enter both worker name and phone number.')
                    return
                  }
                  setDispatchingWorker(true)
                  try {
                    const res = await dispatchWorkerWithOtp({
                      ticketId: dispatchTarget.id,
                      workerName,
                      workerPhone,
                      adminUid: user?.uid,
                    })
                    setDispatchResult(res)
                    toast.success(`Work Order dispatched! OTP: ${res.completionOtp}`)
                  } catch (err) {
                    toast.error(err?.message || 'Failed to dispatch worker')
                  } finally {
                    setDispatchingWorker(false)
                  }
                }}
              >
                {dispatchingWorker ? 'Generating...' : 'Generate Work Order & OTP'}
              </Button>

              {dispatchResult && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30 p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                      Citizen Completion OTP:
                    </span>
                    <span className="font-mono text-base font-bold tracking-widest text-emerald-700 dark:text-emerald-300">
                      {dispatchResult.completionOtp}
                    </span>
                  </div>
                  <p className="break-all font-mono text-[11px] text-gray-600 dark:text-gray-300">
                    {dispatchResult.workOrderUrl}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="w-full gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    asChild
                  >
                    <a
                      href={dispatchResult.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="share-whatsapp-link"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share via WhatsApp
                    </a>
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}