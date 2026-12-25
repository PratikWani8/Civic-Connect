import { useState, Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { Navbar } from '@/components/layout/Navbar'
import { MobileSidebar } from '@/components/layout/MobileSidebar'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { PageSkeleton } from '@/components/common/PageSkeleton'
import { Footer } from '@/components/layout/Footer'
import { EmergencyAlertBanner } from '@/components/citizen/EmergencyAlertBanner'

export function CitizenLayout() {
  const [scrollContainer, setScrollContainer] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  return (
    <div className="accessibility-viewport flex md:h-screen overflow-hidden bg-gray-50 dark:bg-gray-950">
      {isDesktop && <Sidebar className="hidden lg:flex" />}
      <MobileSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex flex-1 flex-col overflow-hidden lg:pl-64">
        <Navbar onMenuClick={() => setSidebarOpen(true)} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        <main id="main-content" tabIndex={-1} ref={setScrollContainer} className="flex flex-1 flex-col overflow-y-auto md:[&>.page-container]:pr-20">
          <div className="page-container flex-1">
            <EmergencyAlertBanner />
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
          <Footer scrollContainer={scrollContainer} />
        </main>
      </div>
    </div>
  )
}
