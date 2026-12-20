import { useMemo } from 'react'
import { AlertTriangle, BarChart3, CheckCircle2, Clock, Filter } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DepartmentCrest } from '@/components/common/DepartmentCrest'
import { useLanguage } from '@/contexts/LanguageContext'
import { formatDurationHours } from '@/utils/sla'
import {
  calculateDepartmentScorecards,
  getBacklogTone,
  getSlaComplianceTone,
} from '@/utils/departmentScorecard'

const departmentTranslationKeys = {
  Roads: 'departmentRoads',
  Sanitation: 'departmentSanitation',
  Electricity: 'departmentElectricity',
  Water: 'departmentWater',
  'Public Safety': 'departmentPublicSafety',
}

const TONE_BADGE_VARIANT = {
  good: 'success',
  warning: 'warning',
  critical: 'destructive',
  neutral: 'secondary',
}

const TONE_TEXT_CLASS = {
  good: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  critical: 'text-red-700 dark:text-red-400',
  neutral: 'text-muted-foreground',
}

const TONE_SURFACE_CLASS = {
  good: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20',
  warning: 'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/20',
  critical: 'border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20',
  neutral: 'border-border/70 bg-muted/20',
}

const TONE_PROGRESS_CLASS = {
  good: 'bg-emerald-500',
  warning: 'bg-amber-500',
  critical: 'bg-red-500',
  neutral: 'bg-muted-foreground/30',
}

function getToneLabelKey(tone) {
  if (tone === 'good') return 'scorecardStatusGood'
  if (tone === 'warning') return 'scorecardStatusWarning'
  if (tone === 'critical') return 'scorecardStatusCritical'
  return 'scorecardStatusNoData'
}

export function DepartmentScorecard({
  complaints = [],
  onSelectDepartment,
  nowMs,
  className = '',
}) {
  const { t, language } = useLanguage()

  const { departments, summary } = useMemo(
    () => calculateDepartmentScorecards(complaints, nowMs),
    [complaints, nowMs]
  )

  const summaryComplianceTone = getSlaComplianceTone(summary.slaComplianceRate)
  const summaryBacklogTone = getBacklogTone(summary.overdueBacklog)

  const formatTurnaround = (hours) => {
    if (hours === null || hours === undefined) return '—'
    return formatDurationHours(Math.round(hours * 10) / 10, language)
  }

  return (
    <Card
      data-testid="department-scorecard"
      className={`mb-6 overflow-hidden border-border/80 shadow-xs ${className}`}
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-100 text-primary-700 dark:bg-primary-950/60 dark:text-primary-300">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold sm:text-lg text-foreground">
                {t('departmentScorecardTitle')}
              </h2>
              <CardDescription className="text-xs sm:text-sm">
                {t('departmentScorecardDescription')}
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={TONE_BADGE_VARIANT[summaryComplianceTone]}
              data-testid="scorecard-overall-compliance"
            >
              {t('slaComplianceRate')}:{' '}
              {summary.slaComplianceRate !== null
                ? `${summary.slaComplianceRate}%`
                : '—'}
            </Badge>
            <Badge
              variant={TONE_BADGE_VARIANT[summaryBacklogTone]}
              data-testid="scorecard-overall-backlog"
            >
              {t('overdueBacklogCount')}: {summary.overdueBacklog}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('avgResolutionTurnaround')}</span>
            </div>
            <p className="mt-1 text-lg font-bold text-foreground">
              {formatTurnaround(summary.avgResolutionHours)}
            </p>
          </div>

          <div
            className={`rounded-lg border p-3 ${TONE_SURFACE_CLASS[summaryComplianceTone]}`}
          >
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('slaComplianceRate')}</span>
            </div>
            <p
              className={`mt-1 text-lg font-bold ${TONE_TEXT_CLASS[summaryComplianceTone]}`}
            >
              {summary.slaComplianceRate !== null
                ? `${summary.slaComplianceRate}%`
                : '—'}
            </p>
          </div>

          <div
            className={`rounded-lg border p-3 ${TONE_SURFACE_CLASS[summaryBacklogTone]}`}
          >
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('overdueBacklogCount')}</span>
            </div>
            <p
              className={`mt-1 text-lg font-bold ${TONE_TEXT_CLASS[summaryBacklogTone]}`}
            >
              {summary.overdueBacklog}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {departments.map((dept) => {
            const deptKey =
              departmentTranslationKeys[dept.department] || dept.department
            const complianceWidth =
              dept.slaComplianceRate !== null
                ? Math.max(0, Math.min(100, dept.slaComplianceRate))
                : 0

            return (
              <div
                key={dept.department}
                data-testid={`department-scorecard-item-${dept.department}`}
                className={`rounded-lg border p-3.5 transition-colors ${TONE_SURFACE_CLASS[dept.complianceTone]}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <DepartmentCrest department={dept.department} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {t(deptKey)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('assignedTicketsLabel').replace(
                          '{count}',
                          dept.totalAssigned
                        )}{' '}
                        ·{' '}
                        {t('slaTargetLabel').replace(
                          '{hours}',
                          dept.slaTargetHours
                        )}
                      </p>
                    </div>
                  </div>

                  <Badge
                    variant={TONE_BADGE_VARIANT[dept.complianceTone]}
                    data-testid={`scorecard-status-${dept.department}`}
                    className="shrink-0"
                  >
                    {t(getToneLabelKey(dept.complianceTone))}
                  </Badge>
                </div>

                <div className="mt-3 space-y-2">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        {t('slaComplianceRate')}
                      </span>
                      <span
                        className={`font-semibold ${TONE_TEXT_CLASS[dept.complianceTone]}`}
                      >
                        {dept.slaComplianceRate !== null
                          ? `${dept.slaComplianceRate}%`
                          : '—'}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/80">
                      <div
                        className={`h-full rounded-full transition-all ${TONE_PROGRESS_CLASS[dept.complianceTone]}`}
                        style={{ width: `${complianceWidth}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                    <div className="rounded-md bg-background/70 px-2.5 py-1.5">
                      <span className="block text-muted-foreground">
                        {t('avgResolutionTurnaround')}
                      </span>
                      <span
                        className={`font-semibold ${TONE_TEXT_CLASS[dept.turnaroundTone]}`}
                      >
                        {formatTurnaround(dept.avgResolutionHours)}
                      </span>
                    </div>

                    <div className="rounded-md bg-background/70 px-2.5 py-1.5">
                      <span className="block text-muted-foreground">
                        {t('overdueBacklogCount')}
                      </span>
                      <span
                        className={`font-semibold ${TONE_TEXT_CLASS[dept.backlogTone]}`}
                      >
                        {dept.overdueBacklog}
                      </span>
                    </div>
                  </div>
                </div>

                {onSelectDepartment && (
                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => onSelectDepartment(dept.department)}
                    >
                      <Filter className="h-3 w-3" aria-hidden="true" />
                      {t('filterByDepartment')}
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
