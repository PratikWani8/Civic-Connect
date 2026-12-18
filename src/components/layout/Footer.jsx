import { Link } from 'react-router-dom'
import {
  Landmark,
  ShieldCheck,
  Clock,
  MapPin,
  BookOpen,
  Info,
} from 'lucide-react'
import { cn } from '@/utils/cn'
import { DEFAULT_MUNICIPAL_WARDS } from '@/utils/spotlightSearch'
import {
  DEFAULT_OFFICE_HOURS,
  MUNICIPAL_CONTACT_INFO,
  MUNICIPAL_DIRECTORY_INFO,
  MUNICIPAL_SLA_SUMMARY,
  CITIZEN_CHARTER_DETAILS,
  RTI_CHARTER_DETAILS,
} from '@/data/municipalData'
import { BackToTop } from '@/components/common/BackToTop'
import { useLanguage } from '@/contexts/LanguageContext'
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

const actionClass = 'w-fit max-w-full rounded py-1.5 text-left text-sm hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300'
const groupClass = 'flex flex-col items-start'
const headingClass = 'mb-2 text-base font-semibold text-white'

function DetailDialog({ label, children }) {
  return (
    <Dialog>
      <DialogTrigger className={actionClass}>{label}</DialogTrigger>
      <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto text-slate-900 dark:text-slate-100">
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function Footer({
  wards = DEFAULT_MUNICIPAL_WARDS,
  officeHours = DEFAULT_OFFICE_HOURS,
  contactInfo = MUNICIPAL_CONTACT_INFO,
  slaSummary = MUNICIPAL_SLA_SUMMARY,
  showBackToTop = true,
  scrollContainer,
  className,
}) {
  const currentYear = new Date().getFullYear()
  const { t } = useLanguage()

  const hasWards = Array.isArray(wards) && wards.length > 0
  const services = [
    { to: '/report', label: 'footerFileGrievance' },
    { to: '/my-reports', label: 'footerTrackComplaint' },
    { to: '/dashboard', label: 'footerCitizenDashboard' },
    { to: '/notifications', label: 'footerCitizenNotifications' },
    { to: '/profile', label: 'footerCitizenProfile' },
  ]

  return (
    <footer
      className={cn(
        'relative border-t border-slate-800 bg-slate-900 text-slate-300 dark:bg-slate-950',
        className
      )}
      aria-label="Municipal Portal Footer"
    >
      <div className="mx-auto max-w-7xl px-5 pt-10 pb-8 md:px-20">
        <div className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-lg font-bold text-white">
              <Landmark className="size-5 text-sky-300" aria-hidden="true" />
              CivicConnect
            </h3>
            <p className="mt-2 text-sm">{t('footerMunicipalPortal')}</p>
            {contactInfo?.email && (
              <a className={cn(actionClass, 'mt-2 block wrap-anywhere')} href={`mailto:${contactInfo.email}`}>
                {contactInfo.email}
              </a>
            )}
            {contactInfo?.helpline && (
              <p className="text-sm">{t('footerHelpline')}: {contactInfo.helpline}</p>
            )}
          </div>

          <nav aria-label={t('footerQuickLinks')} className={groupClass}>
            <h3 className={headingClass}>{t('footerQuickLinks')}</h3>
            {services.map(({ to, label }) => (
              <Link key={to} to={to} className={actionClass}>{t(label)}</Link>
            ))}
          </nav>

          <nav aria-label={t('footerMunicipalSupport')} className={groupClass}>
            <h3 className={headingClass}>{t('footerMunicipalSupport')}</h3>
            <Link to="/help" className={actionClass}>{t('footerHelpSupport')}</Link>
            {officeHours && (
              <DetailDialog label={t('footerOfficeHours')}>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Clock className="size-5" aria-hidden="true" />
                    {officeHours.titleKey ? t(officeHours.titleKey) : officeHours.title || t('footerOfficeHours')}
                  </DialogTitle>
                  <DialogDescription>
                    {officeHours.disclaimerKey ? t(officeHours.disclaimerKey) : officeHours.disclaimer}
                  </DialogDescription>
                </DialogHeader>
                <dl className="mt-4 space-y-3 text-sm">
                  {[
                    ['weekdays', 'footerWeekdays'],
                    ['saturday', 'footerSaturday'],
                    ['sunday', 'footerSundayHolidays'],
                  ].map(([day, label]) => (
                    <div key={day}>
                      <dt className="font-semibold">{t(label)}</dt>
                      <dd>{officeHours[day + 'Key'] ? t(officeHours[day + 'Key']) : officeHours[day]}</dd>
                    </div>
                  ))}
                </dl>
                {contactInfo?.onlineDesk && (
                  <p className="mt-4 text-sm">
                    {contactInfo.onlineDeskKey ? t(contactInfo.onlineDeskKey) : contactInfo.onlineDesk}
                  </p>
                )}
              </DetailDialog>
            )}
            <DetailDialog label={t('footerWardsJurisdiction')}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <MapPin className="h-5 w-5 text-primary-600" aria-hidden="true" />
                  {t('footerWardDialogTitle')}
                </DialogTitle>
                <DialogDescription>
                  {t('footerWardDialogDescription')}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="rounded-lg border border-gray-200 bg-gray-50/50 p-4 dark:border-gray-800 dark:bg-gray-800/40">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {t('footerSupportedWards')}
                    </h4>

                    <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-xs font-semibold text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                      {hasWards
                        ? `${wards.length} ${t('footerWardsConfigured')}`
                        : `0 ${t('footerWards')}`}
                    </span>
                  </div>

                  {hasWards ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 pt-2">
                      {wards.map((ward) => (
                        <div
                          key={ward}
                          className="flex items-center justify-center rounded-md border border-gray-200 bg-white py-2 text-xs font-medium text-gray-800 shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                        >
                          {ward}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t('footerNoWardData')}
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300 flex items-start gap-2">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {MUNICIPAL_DIRECTORY_INFO.descriptionKey
                      ? t(MUNICIPAL_DIRECTORY_INFO.descriptionKey)
                      : MUNICIPAL_DIRECTORY_INFO.description}
                  </span>
                </div>
              </div>
            </DetailDialog>
          </nav>

          <nav aria-label={t('footerLegalTitle')} className={groupClass}>
            <h3 className={headingClass}>{t('footerLegalTitle')}</h3>
            <DetailDialog label={t('footerCharterSla')}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <BookOpen className="h-5 w-5 text-primary-600" aria-hidden="true" />
                  {t(CITIZEN_CHARTER_DETAILS.titleKey)}
                </DialogTitle>
                <DialogDescription>
                  {t(CITIZEN_CHARTER_DETAILS.summaryKey)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    {t('footerSlaDeadlines')}
                  </h4>

                  <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                        <tr>
                          <th className="px-3 py-2 font-semibold">{t('footerCivicCategory')}</th>
                          <th className="px-3 py-2 font-semibold">{t('footerTargetSla')}</th>
                          <th className="px-3 py-2 font-semibold hidden sm:table-cell">
                            {t('footerScope')}
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                        {slaSummary.map((item) => (
                          <tr key={item.category}>
                            <td className="px-3 py-2 font-medium text-gray-900 dark:text-white">
                              {item.categoryKey ? t(item.categoryKey) : item.category}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold text-primary-600 dark:text-primary-400">
                              {item.duration}
                            </td>
                            <td className="px-3 py-2 text-gray-500 dark:text-gray-400 hidden sm:table-cell">
                              {item.descriptionKey
                                ? t(item.descriptionKey)
                                : item.description}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    {t('footerCharterCommitments')}
                  </h4>

                  <ul className="space-y-1.5 text-xs text-gray-600 dark:text-gray-300">
                    {CITIZEN_CHARTER_DETAILS.commitments.map((commitment, index) => (
                      <li key={index} className="flex items-start gap-2">
                        <span className="font-bold text-primary-600 dark:text-primary-400">&bull;</span>
                        <span>
                          {CITIZEN_CHARTER_DETAILS.commitmentKeys?.[index]
                            ? t(CITIZEN_CHARTER_DETAILS.commitmentKeys[index])
                            : commitment}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </DetailDialog>
            <DetailDialog label={t('footerRTI')}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <ShieldCheck className="h-5 w-5 text-primary-600" aria-hidden="true" />
                  {t(RTI_CHARTER_DETAILS.titleKey)}
                </DialogTitle>
                <DialogDescription>
                  {t(RTI_CHARTER_DETAILS.summaryKey)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    {t('footerRtiGuidelinesHeading')}
                  </h4>

                  <ul className="space-y-2 text-xs text-gray-600 dark:text-gray-300">
                    {RTI_CHARTER_DETAILS.guidelines.map((guideline, index) => (
                      <li key={index} className="flex items-start gap-2">
                        <span className="font-bold text-primary-600 dark:text-primary-400">&bull;</span>
                        <span>
                          {RTI_CHARTER_DETAILS.guidelineKeys?.[index]
                            ? t(RTI_CHARTER_DETAILS.guidelineKeys[index])
                            : guideline}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </DetailDialog>
            <Link to="/help" className={actionClass}>{t('footerPrivacyPolicy')}</Link>
            <Link to="/help" className={actionClass}>{t('footerTerms')}</Link>
          </nav>
        </div>

        <p className="mt-7 border-t border-slate-700 pt-5 text-xs text-slate-400">
          &copy; {currentYear} CivicConnect Municipal Corporation. {t('footerAllRightsReserved')}
        </p>
      </div>
      {showBackToTop && <BackToTop targetContainer={scrollContainer} className="left-3 right-auto bottom-3 sm:left-3 sm:right-auto sm:bottom-3 md:[&_span]:hidden" />}
    </footer>
  )
}

export default Footer
