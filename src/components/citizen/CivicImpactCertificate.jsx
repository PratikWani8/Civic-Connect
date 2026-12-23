import { Award, Printer, Trophy } from 'lucide-react'
import { DepartmentCrest } from '@/components/common/DepartmentCrest'

export function CivicImpactCertificate({
  userName = 'Citizen',
  stats = {},
  score = {},
  rank,
  badges = [],
}) {
  const resolvedCount = stats?.totalResolved ?? 0
  const unlockedBadges = badges.filter((badge) => badge.unlocked)
  const numericRank =
    typeof rank === 'number' ? rank : rank?.rank

  const rankLabel =
    Number.isFinite(numericRank) && numericRank > 0
      ? `#${numericRank}`
      : 'Not ranked yet'

  return (
    <section
      className="civic-impact-certificate rounded-xl border-2 border-amber-300 bg-white p-6 shadow-sm dark:border-amber-700 dark:bg-gray-900"
      aria-labelledby="civic-certificate-title"
      data-testid="civic-impact-certificate"
    >
      <div className="flex flex-col items-center text-center">
        <DepartmentCrest
          department="unassigned"
          variant="avatar"
          size="md"
          showLabel={false}
          className="mb-3"
        />

        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-400">
          Civic-Connect Recognition
        </p>

        <h2
          id="civic-certificate-title"
          className="mt-2 text-2xl font-bold text-gray-900 dark:text-white"
        >
          Neighborhood Impact Certificate
        </h2>

        <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
          This certificate recognizes the civic contributions of
        </p>

        <p className="mt-2 text-2xl font-bold text-primary-700 dark:text-primary-300">
          {userName || 'Citizen'}
        </p>

        <p className="mt-2 max-w-xl text-sm text-gray-600 dark:text-gray-300">
          For helping improve the neighborhood through community
          participation and civic reporting.
        </p>
      </div>

      <div className="my-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-amber-50 p-4 text-center dark:bg-amber-950/30">
          <Trophy className="mx-auto mb-2 h-5 w-5 text-amber-600" />
          <p className="text-2xl font-bold text-gray-900 dark:text-white">
            {resolvedCount}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Reports Resolved
          </p>
        </div>

        <div className="rounded-lg bg-primary-50 p-4 text-center dark:bg-primary-950/30">
          <Award className="mx-auto mb-2 h-5 w-5 text-primary-600" />
          <p className="text-2xl font-bold text-gray-900 dark:text-white">
            {rankLabel}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Civic Leaderboard Rank
          </p>
        </div>

        <div className="rounded-lg bg-emerald-50 p-4 text-center dark:bg-emerald-950/30">
          <Award className="mx-auto mb-2 h-5 w-5 text-emerald-600" />
          <p className="text-2xl font-bold text-gray-900 dark:text-white">
            {score?.allTimeScore ?? 0}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Total Civic Points
          </p>
        </div>
      </div>

      <div className="border-t border-gray-200 pt-4 dark:border-gray-700">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
          Unlocked Achievements ({unlockedBadges.length})
        </h3>

        {unlockedBadges.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {unlockedBadges.map((badge) => (
              <li
                key={badge.id}
                className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
              >
                {badge.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            No achievements unlocked yet. Keep contributing!
          </p>
        )}
      </div>

      <div className="mt-6 flex justify-center no-print">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          aria-label="Download or print impact certificate"
        >
          <Printer className="h-4 w-4" />
          Download / Print Certificate
        </button>
      </div>
    </section>
  )
}
