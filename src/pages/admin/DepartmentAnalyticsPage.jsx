import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { Download, BarChart3 } from 'lucide-react'
import toast from 'react-hot-toast'
import { db } from '@/firebase/services'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  analyticsToCsv,
  buildResolutionTrends,
  calculateDepartmentAnalytics,
  filterAnalyticsComplaints,
} from '@/utils/departmentAnalytics'

function downloadCsv(content) {
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `department-performance-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function MetricCard({ label, value, detail }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  )
}

export function DepartmentAnalyticsPage() {
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [department, setDepartment] = useState('all')
  const [category, setCategory] = useState('all')
  const [period, setPeriod] = useState('weekly')

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'issues'),
      (snapshot) => {
        setComplaints(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
        setLoading(false)
        setError(false)
      },
      (err) => {
        console.error('Department analytics load failed:', err)
        setLoading(false)
        setError(true)
      }
    )
    return unsubscribe
  }, [])

  const departments = useMemo(
    () => [...new Set(complaints.map((item) => item.department || 'Unassigned'))].sort(),
    [complaints]
  )
  const categories = useMemo(
    () => [...new Set(complaints.map((item) => item.category || 'Uncategorized'))].sort(),
    [complaints]
  )

  const filtered = useMemo(
    () => filterAnalyticsComplaints(complaints, { startDate, endDate, department, category }),
    [complaints, startDate, endDate, department, category]
  )
  const metrics = useMemo(() => calculateDepartmentAnalytics(filtered), [filtered])
  const trends = useMemo(() => buildResolutionTrends(filtered, period), [filtered, period])
  const maxTrend = Math.max(1, ...trends.map((item) => item.reported))

  const exportReport = () => {
    downloadCsv(analyticsToCsv(filtered))
    toast.success('Analytics CSV exported')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Department Performance Analytics"
        description="Historical complaint trends and departmental resolution performance"
      />

      <Card>
        <CardHeader><CardTitle className="text-base">Report filters</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm text-muted-foreground">
            From
            <input aria-label="Start date" type="date" value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3 text-foreground" />
          </label>
          <label className="text-sm text-muted-foreground">
            To
            <input aria-label="End date" type="date" value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3 text-foreground" />
          </label>
          <label className="text-sm text-muted-foreground">
            Department
            <select aria-label="Department" value={department} onChange={(event) => setDepartment(event.target.value)}
              className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3 text-foreground">
              <option value="all">All departments</option>
              {departments.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm text-muted-foreground">
            Category
            <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}
              className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3 text-foreground">
              <option value="all">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <div className="flex items-end">
            <Button onClick={exportReport} disabled={loading || filtered.length === 0} className="w-full gap-2">
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
        Unable to load analytics. Check your administrator access and connection, then refresh.
      </p>}
      {loading ? (
        <p className="py-8 text-center text-muted-foreground">Loading historical complaint records…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="Total complaints" value={metrics.total} />
            <MetricCard label="Resolved complaints" value={metrics.resolved} />
            <MetricCard label="Pending workload" value={metrics.pending} />
            <MetricCard label="Resolution rate" value={metrics.resolutionRate === null ? '—' : `${metrics.resolutionRate}%`} />
            <MetricCard label="Reopened rate" value={metrics.reopenedRate === null ? '—' : `${metrics.reopenedRate}%`} />
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Average resolution time</CardTitle></CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{metrics.averageResolutionHours === null ? '—' : `${metrics.averageResolutionHours} hours`}</p>
              <p className="mt-1 text-sm text-muted-foreground">Calculated from resolved complaints with valid creation and resolution timestamps</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base"><BarChart3 className="h-5 w-5" /> Complaint trends</CardTitle>
              <div className="flex gap-2">
                <Button size="sm" variant={period === 'weekly' ? 'default' : 'outline'} onClick={() => setPeriod('weekly')}>Weekly</Button>
                <Button size="sm" variant={period === 'monthly' ? 'default' : 'outline'} onClick={() => setPeriod('monthly')}>Monthly</Button>
              </div>
            </CardHeader>
            <CardContent>
              {trends.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No trend data for this filter.</p> : (
                <div className="space-y-3">
                  {trends.slice(-16).map((item) => (
                    <div key={item.period} className="grid grid-cols-[90px_1fr_65px] items-center gap-3 text-sm">
                      <span className="text-muted-foreground">{item.period}</span>
                      <div className="h-5 overflow-hidden rounded bg-muted">
                        <div className="h-full rounded bg-primary" style={{ width: `${item.reported / maxTrend * 100}%` }} />
                      </div>
                      <span className="text-right tabular-nums">{item.reported} / {item.resolved}</span>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">Bars show complaints reported; the final figures show reported / resolved.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {[
              ['Department performance', metrics.departments],
              ['Category breakdown', metrics.categories],
              ['Ward breakdown', metrics.wards],
            ].map(([title, items]) => (
              <Card key={title}>
                <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {items.length === 0 ? <p className="text-sm text-muted-foreground">No records available.</p> : items.map((item) => (
                    <div key={item.name} className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">{item.resolved} resolved · {item.pending} pending</p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums">{item.total}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default DepartmentAnalyticsPage