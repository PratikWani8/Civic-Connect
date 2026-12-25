import { lazy, Suspense } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { ProtectedRoute } from '@/components/common/ProtectedRoute'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { CitizenLayout } from '@/layouts/CitizenLayout'
import { AdminLayout } from '@/layouts/AdminLayout'
import { OfficerLayout } from '@/layouts/OfficerLayout'
import { PageSkeleton } from '@/components/common/PageSkeleton'

const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })))
const TransparencyPortalPage = lazy(() =>
  import('@/pages/public/TransparencyPortalPage').then((m) => ({
    default: m.TransparencyPortalPage,
  }))
)
const CivicAnalyticsPage = lazy(() =>
  import('@/pages/public/CivicAnalyticsPage').then((m) => ({
    default: m.CivicAnalyticsPage,
  }))
)
const AuthPage = lazy(() => import('@/pages/auth/AuthPage').then((m) => ({ default: m.AuthPage })))
const WorkerWorkOrderPage = lazy(() =>
  import('@/pages/public/WorkerWorkOrderPage').then((m) => ({
    default: m.WorkerWorkOrderPage,
  }))
)
const PublicInfrastructurePage = lazy(() =>
  import('@/pages/public/PublicInfrastructurePage').then((m) => ({
    default: m.PublicInfrastructurePage,
  }))
)
const DashboardPage = lazy(() => import('@/pages/citizen/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const ReportPage = lazy(() => import('@/pages/citizen/ReportPage').then((m) => ({ default: m.ReportPage })))
const MyReportsPage = lazy(() => import('@/pages/citizen/MyReportsPage').then((m) => ({ default: m.MyReportsPage })))
const ComplaintConfirmationPage = lazy(() =>
  import('@/pages/citizen/ComplaintConfirmationPage').then((m) => ({
    default: m.ComplaintConfirmationPage,
  }))
)
const NotificationsPage = lazy(() => import('@/pages/citizen/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const ProfilePage = lazy(() => import('@/pages/citizen/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ComplaintDetailsPage = lazy(() => import('@/pages/citizen/ComplaintDetailsPage').then((m) => ({ default: m.ComplaintDetailsPage })))
const HelpPage = lazy(() => import('@/pages/citizen/HelpPage').then((m) => ({ default: m.HelpPage })))
const AccessibilityHubPage = lazy(() => import('@/pages/citizen/AccessibilityHubPage').then((m) => ({ default: m.AccessibilityHubPage })))

const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })))
const AdminReportsPage = lazy(() => import('@/pages/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })))
const DepartmentAnalyticsPage = lazy(() => import('@/pages/admin/DepartmentAnalyticsPage').then((m) => ({ default: m.DepartmentAnalyticsPage })))
const AdminComplaintDetailsPage = lazy(() => import('@/pages/admin/AdminComplaintDetailsPage').then((m) => ({ default: m.AdminComplaintDetailsPage })))
const AdminNotificationsPage = lazy(() => import('@/pages/admin/AdminNotificationsPage').then((m) => ({ default: m.AdminNotificationsPage })))
const AdminBroadcastPage = lazy(() => import('@/pages/admin/AdminBroadcastPage').then((m) => ({ default: m.AdminBroadcastPage })))
const AdminSettingsPage = lazy(() => import('@/pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })))
const AdminUtilityIntelligencePage = lazy(() => import('@/pages/admin/AdminUtilityIntelligencePage').then((m) => ({ default: m.AdminUtilityIntelligencePage })))
const AdminAccessibilityAnalyticsPage = lazy(() => import('@/pages/admin/AdminAccessibilityAnalyticsPage').then((m) => ({ default: m.AdminAccessibilityAnalyticsPage })))
const AdminAssetsPage = lazy(() => import('@/pages/admin/AdminAssetsPage').then((m) => ({ default: m.AdminAssetsPage })))
const OfficerDashboardPage = lazy(() => import('@/pages/officer/OfficerDashboardPage').then((m) => ({ default: m.OfficerDashboardPage })))
const AdminEquityAnalyzerPage = lazy(() => import('@/pages/admin/AdminEquityAnalyzerPage').then((m) => ({ default: m.AdminEquityAnalyzerPage })))
const AdminInfrastructurePage = lazy(() => import('@/pages/admin/AdminInfrastructurePage').then((m) => ({ default: m.AdminInfrastructurePage })))
const AdminIntelligenceCenterPage = lazy(() => import('@/pages/admin/AdminIntelligenceCenterPage').then((m) => ({ default: m.AdminIntelligenceCenterPage })))
const InfrastructureIntelligencePage = lazy(() =>
  import('@/features/infrastructure-maintenance/pages/InfrastructureIntelligencePage').then((m) => ({
    default: m.InfrastructureIntelligencePage,
  }))
)
const OfficerWorkOrderPage = lazy(() => import('@/pages/officer/OfficerWorkOrderPage').then((m) => ({ default: m.OfficerWorkOrderPage })))

const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })))

export function AppRoutes() {
  const location = useLocation()
  const routeResetKey = `${location.pathname}${location.search}${location.hash}`

  return (
    <ErrorBoundary resetKey={routeResetKey}>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/transparency" element={<TransparencyPortalPage />} />
        <Route path="/transparency/widget" element={<TransparencyPortalPage embedMode={true} />} />
        <Route path="/analytics" element={<CivicAnalyticsPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/worker/:ticketId" element={<WorkerWorkOrderPage />} />
        <Route path="/infrastructure/:assetCode" element={<PublicInfrastructurePage />} />

        <Route
          element={
            <ProtectedRoute requiredRole="citizen">
              <CitizenLayout />
            </ProtectedRoute>
          }
        >
                    <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/my-reports" element={<MyReportsPage />} />

          <Route
            path="/complaint-confirmation"
            element={<ComplaintConfirmationPage />}
          />

          <Route path="/report/:id" element={<ComplaintDetailsPage />} />
          <Route path="/complaints/:id" element={<ComplaintDetailsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/accessibility" element={<AccessibilityHubPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/help" element={<HelpPage />} />
        </Route>

        <Route
          element={
            <ProtectedRoute requiredRole="admin">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/admin/analytics" element={<DepartmentAnalyticsPage />} />
          <Route path="/admin/reports/:id" element={<AdminComplaintDetailsPage />} />
          <Route path="/admin/utilities" element={<AdminUtilityIntelligencePage />} />
          <Route path="/admin/assets" element={<AdminAssetsPage />} />
          <Route path="/admin/accessibility" element={<AdminAccessibilityAnalyticsPage />} />
          <Route path="/admin/equity" element={<AdminEquityAnalyzerPage />} />
          <Route path="/admin/infrastructure" element={<AdminInfrastructurePage />} />
          <Route path="/admin/intelligence" element={<AdminIntelligenceCenterPage />} />
          <Route path="/admin/infrastructure-intelligence" element={<InfrastructureIntelligencePage />} />
          <Route path="/admin/notifications" element={<AdminNotificationsPage />} />
          <Route path="/admin/broadcasts" element={<AdminBroadcastPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
        </Route>

        <Route
          element={
            <ProtectedRoute requiredRole="officer">
              <OfficerLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/officer" element={<OfficerDashboardPage />} />
          <Route path="/officer/work-order/:id" element={<OfficerWorkOrderPage />} />
        </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}
