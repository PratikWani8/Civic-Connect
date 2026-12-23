import { useState, useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  ShieldAlert,
  Wrench,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  fetchWorkerTicket,
  completeWorkerProofOfWork,
} from '@/firebase/workerOtpDispatch'
import { uploadWorkerProofImage } from '@/firebase/storage'
import { getDisplayId } from '@/firebase/complaintId'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function WorkerWorkOrderPage() {
  const { ticketId } = useParams()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''

  const [ticket, setTicket] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [beforeFile, setBeforeFile] = useState(null)
  const [afterFile, setAfterFile] = useState(null)
  const [enteredOtp, setEnteredOtp] = useState('')
  const [notes, setNotes] = useState('')
  const [geoCoords, setGeoCoords] = useState(null)
  const [capturingGps, setCapturingGps] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')

    fetchWorkerTicket(ticketId, token)
      .then((data) => {
        if (!active) return
        setTicket(data)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Unable to load work order.')
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [ticketId, token])

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported on this device.')
      return
    }
    setCapturingGps(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
        })
        setCapturingGps(false)
        toast.success('On-site GPS coordinates captured.')
      },
      () => {
        setCapturingGps(false)
        toast.error('Could not acquire GPS location. Please enable location permissions.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || !ticket) return

    const hasOtp = /^\d{4}$/.test(enteredOtp.trim())
    const hasGeoPhoto = Boolean(afterFile && geoCoords)
    if (!hasOtp && !hasGeoPhoto) {
      toast.error(
        'Enter the 4-digit citizen completion OTP OR capture an After photo with on-site GPS.'
      )
      return
    }

    setSubmitting(true)
    try {
      let beforeUpload = null
      let afterUpload = null

      if (beforeFile) {
        beforeUpload = await uploadWorkerProofImage(beforeFile, ticketId, 'before')
      }
      if (afterFile) {
        afterUpload = await uploadWorkerProofImage(afterFile, ticketId, 'after')
      }

      const result = await completeWorkerProofOfWork({
        ticketId,
        token,
        enteredOtp,
        beforeUpload,
        afterUpload,
        geoCoords,
        notes,
      })

      setTicket((prev) => ({
        ...prev,
        status: 'Resolved',
        otpVerified: result.otpVerified,
      }))
      toast.success('Work Order completed! Ticket marked as Resolved.')
    } catch (err) {
      console.error('Worker proof submission failed:', err)
      toast.error(err?.message || 'Failed to complete work order.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 p-4">
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Verifying Work Order Token...
        </div>
      </div>
    )
  }

  if (error || !ticket) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 p-4">
        <Card className="w-full max-w-md border-red-200 dark:border-red-900/50">
          <CardContent className="p-6 text-center space-y-3">
            <ShieldAlert className="h-10 w-10 text-red-500 mx-auto" />
            <h1 className="text-lg font-bold text-gray-900 dark:text-white">
              Work Order Access Denied
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {error || 'Invalid or expired work-order token.'}
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const googleMapsUrl =
    ticket.latitude && ticket.longitude
      ? `https://www.google.com/maps/dir/?api=1&destination=${ticket.latitude},${ticket.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ticket.address || '')}`

  const isResolved = ticket.status === 'Resolved'

  return (
    <div
      data-testid="worker-mobile-page"
      className="min-h-screen bg-gray-50 dark:bg-gray-950 px-4 py-6"
    >
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-mono font-semibold text-gray-500">
                {getDisplayId(ticket)}
              </p>
              <p className="text-sm font-bold text-gray-900 dark:text-white">
                Field Technician Work Order
              </p>
            </div>
          </div>
          <Badge variant={isResolved ? 'success' : 'warning'}>{ticket.status}</Badge>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{ticket.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-gray-600 dark:text-gray-300">
            <p>{ticket.description}</p>
            {ticket.address && (
              <div className="flex items-start gap-1.5 text-gray-700 dark:text-gray-200">
                <MapPin className="h-4 w-4 text-primary-600 shrink-0 mt-0.5" />
                <span>{ticket.address}</span>
              </div>
            )}
            <Button type="button" className="w-full h-11 gap-2" asChild>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="open-google-maps-btn"
              >
                <Navigation className="h-4 w-4" />
                Open in Google Maps
              </a>
            </Button>
          </CardContent>
        </Card>

        {isResolved ? (
          <Card className="border-emerald-300 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <CardContent className="p-6 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
              <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
                Work Order Completed
              </h2>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                This grievance has been verified and marked Resolved.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Proof-of-Work &amp; OTP Verification</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="worker-before-photo" className="text-xs">
                      Before Photo
                    </Label>
                    <label
                      htmlFor="worker-before-photo"
                      className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 p-3 text-center text-[11px] cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900"
                    >
                      <Camera className="h-4 w-4 text-gray-500" />
                      <span className="truncate w-full">
                        {beforeFile ? beforeFile.name : 'Capture Before'}
                      </span>
                    </label>
                    <input
                      id="worker-before-photo"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => setBeforeFile(e.target.files?.[0] || null)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="worker-after-photo" className="text-xs">
                      After Photo
                    </Label>
                    <label
                      htmlFor="worker-after-photo"
                      className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-primary-300 dark:border-primary-800 p-3 text-center text-[11px] cursor-pointer hover:bg-primary-50/40 dark:hover:bg-primary-950/30"
                    >
                      <Camera className="h-4 w-4 text-primary-600" />
                      <span className="truncate w-full">
                        {afterFile ? afterFile.name : 'Capture After'}
                      </span>
                    </label>
                    <input
                      id="worker-after-photo"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => setAfterFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="worker-otp" className="text-xs flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-primary-600" />
                    Citizen 4-Digit Completion OTP
                  </Label>
                  <Input
                    id="worker-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Enter 4-digit OTP (e.g. 4821)"
                    value={enteredOtp}
                    onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 text-xs">
                  <span className="text-gray-600 dark:text-gray-400">
                    {geoCoords
                      ? `GPS: ${geoCoords.latitude}, ${geoCoords.longitude}`
                      : 'Or attach on-site GPS for geo-verified photo proof'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={capturingGps}
                    onClick={handleCaptureGps}
                    className="h-7 text-xs shrink-0"
                  >
                    {capturingGps ? 'Locating...' : geoCoords ? 'GPS Ready' : 'Capture GPS'}
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="worker-notes" className="text-xs">
                    Technician Remarks
                  </Label>
                  <textarea
                    id="worker-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Notes on repair / completion..."
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-xs"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Verify &amp; Mark Resolved
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
