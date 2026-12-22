

import { useState, useEffect, useRef } from 'react'
import { Camera, Save, Loader2, BellRing, Trophy } from 'lucide-react'
import { doc, getDoc } from 'firebase/firestore'
import { getCitizenComplaintExport, recordCitizenDataExport } from '@/firebase/citizenDataExport'
import { db } from '@/firebase/services'
import { validateProfilePhoto, uploadProfilePhoto } from '@/firebase/storage'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Separator } from '@/components/ui/separator'
import { useAuth } from '@/hooks/useAuth'
import {
  getPushPermissionStatus,
  requestPushPermission,
} from '@/firebase/notifications'
import {
  loadNotificationPreferences,
  saveNotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from '@/firebase/notificationPreferences'
import { useCivicGamification } from '@/hooks/useCivicGamification'
import { BadgesShowcaseCard } from '@/components/citizen/BadgesShowcaseCard'
import { CivicChampionLeaderboardCard } from '@/components/citizen/CivicChampionLeaderboardCard'
import { CivicImpactCertificate } from '@/components/citizen/CivicImpactCertificate'
import { useLanguage } from '@/contexts/LanguageContext'
import { sanitizeText } from '@/utils/sanitize'
import toast from 'react-hot-toast'

function PreferenceSwitch({
  label,
  checked,
  onChange,
  disabled = false,
}) {
  return (
    <label className="inline-flex cursor-pointer items-center">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="sr-only peer"
      />

      <span
        aria-hidden="true"
        className={`relative h-6 w-11 rounded-full transition-colors
          peer-focus-visible:outline peer-focus-visible:outline-2
          peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600
          peer-disabled:cursor-not-allowed peer-disabled:opacity-50
          ${checked ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600'}`}
      >
        <span
          className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white transition-transform
            ${checked ? 'translate-x-5' : 'translate-x-0'}`}
        />
      </span>
    </label>
  )
}

export function ProfilePage() {
  const { user, updateUserProfile } = useAuth()
  const { t } = useLanguage()

  const [name, setName] = useState(user?.name || '')
  const [email] = useState(user?.email || '')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [baseline, setBaseline] = useState({
    name: user?.name || '',
    phone: '',
    address: '',
  })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const fileInputRef = useRef(null)

  const [permissionStatus, setPermissionStatus] = useState(() =>
    getPushPermissionStatus()
  )
  const [requestingPush, setRequestingPush] = useState(false)
  const [updatingPreference, setUpdatingPreference] = useState(null)
  const [preferences, setPreferences] = useState(
    DEFAULT_NOTIFICATION_PREFERENCES
  )
  const [preferencesLoading, setPreferencesLoading] = useState(true)
  const [exportRecords, setExportRecords] = useState(null)
  const [exportLoading, setExportLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  // Live Civic Gamification & Leaderboard State
  const {
    badges,
    score,
    level,
    stats: gamificationStats,
    leaderboard,
    currentUserRank,
    loading: gamificationLoading,
  } = useCivicGamification(user)

  // Keep local photo state synced with AuthContext updates.
  useEffect(() => {
    setPhotoURL(user?.photoURL || '')
  }, [user?.photoURL])

  // Revoke temporary blob preview URLs on change/unmount.
  useEffect(() => {
    return () => {
      if (
        previewUrl &&
        previewUrl.startsWith('blob:') &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  // Load the user's personal profile information.
  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    let cancelled = false

    getDoc(doc(db, 'users', user.uid))
      .then((snap) => {
        if (cancelled || !snap.exists()) return

        const data = snap.data()
        const loadedName = data.name || user?.name || ''
        const loadedPhone = data.phone || ''
        const loadedAddress = data.address || ''

        if (data.name) setName(data.name)
        setPhone(loadedPhone)
        setAddress(loadedAddress)
        setBaseline({
          name: loadedName,
          phone: loadedPhone,
          address: loadedAddress,
        })
      })
      .catch((err) => {
        console.error('Profile load error:', err)
        toast.error(t('profileLoadError'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user?.uid, user?.name, t])

  // Load the user's saved notification preferences.
  useEffect(() => {
    if (!user?.uid) {
      setPreferencesLoading(false)
      return
    }

    let cancelled = false

    setPreferencesLoading(true)

    loadNotificationPreferences(user.uid)
      .then((savedPreferences) => {
        if (!cancelled) {
          setPreferences(savedPreferences)
        }
      })
      .catch((error) => {
        console.error('Could not load notification preferences:', error)
        toast.error(t('profilePreferencesLoadError'))
      })
      .finally(() => {
        if (!cancelled) setPreferencesLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [user?.uid, user?.name, t])

  // Save sound and email digest preferences.
  const handlePreferenceChange = async (key, value) => {
    if (!user?.uid || updatingPreference) return

    setUpdatingPreference(key)

    try {
      if (key === 'sound' && value) {
        const initialized = await initializeNotificationAudio()

        if (!initialized) {
          toast.error(t('profileAudioInitError'))
          return
        }
      }

      const updatedPreferences = await saveNotificationPreferences(
        user.uid,
        { [key]: value }
      )

      setPreferences(updatedPreferences)
      toast.success(t('profilePreferencesUpdated'))
    } catch (error) {
      console.error('Could not update notification preferences:', error)
      toast.error(t('profilePreferencesUpdateError'))
    } finally {
      setUpdatingPreference(null)
    }
  }

  // Push notifications require browser permission.
  const handlePushPreferenceChange = async (enabled) => {
    if (!user?.uid || requestingPush || updatingPreference) return

    setRequestingPush(true)
    setUpdatingPreference('push')

    try {
      if (enabled) {
        const result = await requestPushPermission(user.uid)

        setPermissionStatus(result.status)

        if (result.status !== 'granted') {
          if (result.status === 'denied') {
            toast.error(t('profilePushBlocked'))
          } else if (result.status === 'unsupported') {
            toast.error(t('profilePushUnsupported'))
          } else {
            toast.error(t('profilePushEnableError'))
          }

          return
        }

        const updatedPreferences = await saveNotificationPreferences(
          user.uid,
          { push: true }
        )

        setPreferences(updatedPreferences)
        toast.success(t('profilePushTurnedOn'))
        return
      }

      // Disable push without deleting the saved FCM token.
      const updatedPreferences = await saveNotificationPreferences(
        user.uid,
        { push: false }
      )

      setPreferences(updatedPreferences)
      toast.success(t('profilePushTurnedOff'))
    } catch (error) {
      console.error('Could not update push notifications:', error)
      toast.error(t('profilePushSettingsError'))
    } finally {
      setRequestingPush(false)
      setUpdatingPreference(null)
    }
  }

  const displayedPhotoUrl = previewUrl || photoURL || user?.photoURL || ''

  const handlePhotoButtonClick = () => {
    if (uploadingPhoto || loading) return
    fileInputRef.current?.click()
  }

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || uploadingPhoto) return

    const validation = validateProfilePhoto(file)
    if (!validation.valid) {
      toast.error(validation.error)
      return
    }

    if (!user?.uid) {
      toast.error(t('profilePhotoUploadError'))
      return
    }

    if (
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      setPreviewUrl(URL.createObjectURL(file))
    }

    setUploadingPhoto(true)

    try {
      const { downloadUrl } = await uploadProfilePhoto(file, user.uid)
      await updateUserProfile({ photoURL: downloadUrl })
      setPhotoURL(downloadUrl)
      toast.success(t('profilePhotoUpdated'))
    } catch (err) {
      console.error('Profile photo upload error:', err)
      toast.error(t('profilePhotoUploadError'))
    } finally {
      setUploadingPhoto(false)
      setPreviewUrl(null)
    }
  }

  const isDirty =
    name !== baseline.name ||
    phone !== baseline.phone ||
    address !== baseline.address

  const handleNameChange = (value) => {
    setName(value)
    if (errors.name && sanitizeText(value)) {
      setErrors((prev) => ({ ...prev, name: undefined }))
    }
  }

  const handlePhoneChange = (value) => {
    setPhone(value)
    const clean = sanitizeText(value)
    if (errors.phone && (!clean || /^[\d\s()+.-]{7,20}$/.test(clean))) {
      setErrors((prev) => ({ ...prev, phone: undefined }))
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()

    if (saving) return

    const cleanName = sanitizeText(name)
    const cleanPhone = sanitizeText(phone)
    const cleanAddress = sanitizeText(address)

    const nextErrors = {}

    if (!cleanName) {
      nextErrors.name = t('profileEnterName')
    }

    if (cleanPhone && !/^[\d\s()+.-]{7,20}$/.test(cleanPhone)) {
      nextErrors.phone = t('profileInvalidPhone')
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      toast.error(nextErrors.name || nextErrors.phone)
      return
    }

    setErrors({})
    setSaving(true)

    try {
      await updateUserProfile({
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
      })

      setName(cleanName)
      setPhone(cleanPhone)
      setAddress(cleanAddress)
      setBaseline({
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
      })
      toast.success(t('profileUpdated'))
    } catch (err) {
      console.error('Profile save error:', err)
      toast.error(t('profileUpdateError'))
    } finally {
      setSaving(false)
    }
  }

  const handlePreviewExport = async () => {
    if (!user?.uid || exportLoading || exporting) return
    setExportLoading(true)
    setExportRecords(null)
    try {
      const records = await getCitizenComplaintExport(user.uid)
      setExportRecords(records)
      if (records.length === 0) toast.success('No complaints found in your account.')
    } catch (error) {
      console.error('Complaint export preview failed:', error)
      toast.error(error.message || 'Could not prepare your export.')
    } finally {
      setExportLoading(false)
    }
  }

  const handleDownloadExport = async () => {
    if (!user?.uid || !Array.isArray(exportRecords) || exporting) return
    setExporting(true)
    try {
      await recordCitizenDataExport(user.uid, exportRecords.length)
      const payload = {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        complaints: exportRecords,
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `my-complaints-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success('Your complaint data has been exported.')
    } catch (error) {
      console.error('Complaint export failed:', error)
      toast.error(error.message || 'Could not export your data. Please try again.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <div>
      <PageHeader
        title={t('profile')}
        description={t('profileDescription')}
      />

      <div className="max-w-3xl space-y-6">
        {/* User Identity Header Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="relative shrink-0">
                <UserAvatar
                  src={displayedPhotoUrl}
                  name={user?.name}
                  alt={
                    user?.name
                      ? `${user.name} ${t('profilePhotoAlt')}`
                      : t('profilePhotoAlt')
                  }
                  className="h-20 w-20 ring-1 ring-gray-200 dark:ring-gray-700"
                  fallbackClassName="bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 text-xl font-semibold"
                />

                {uploadingPhoto && (
                  <div
                    className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"
                    aria-hidden="true"
                  >
                    <Loader2 className="h-5 w-5 animate-spin text-white" />
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={t('profileUploadPhoto')}
                  tabIndex={-1}
                  onChange={handlePhotoChange}
                  disabled={uploadingPhoto || loading}
                  className="sr-only"
                />

                <button
                  type="button"
                  onClick={handlePhotoButtonClick}
                  disabled={uploadingPhoto || loading}
                  aria-label={t('profileUploadPhoto')}
                  aria-busy={uploadingPhoto}
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-primary-600 text-white shadow-sm transition-colors hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-900"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-gray-900 dark:text-white">
                  {user?.name}
                </h2>

                <p className="break-all text-sm text-gray-500 dark:text-gray-400 sm:break-normal sm:truncate">
                  {user?.email}
                </p>

                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="inline-flex items-center rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 capitalize">
                    {user?.role}
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-950/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    <Trophy className="h-3 w-3 text-amber-500" />
                    {level?.title || t('profileCivicExplorer')}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Badges & Gamification Showcase Card */}
        <BadgesShowcaseCard
          badges={badges}
          score={score}
          level={level}
          stats={gamificationStats}
          loading={gamificationLoading}
        />

        {/* Neighborhood Impact Certificate */}
        <CivicImpactCertificate
          userName={user?.name || name}
          stats={gamificationStats}
          score={score}
          rank={currentUserRank}
          badges={badges}
        />
        <CivicChampionLeaderboardCard
          leaderboard={leaderboard}
          currentUserRank={currentUserRank}
          currentUserId={user?.uid}
          monthName={score?.monthName || t('profileThisMonth')}
          loading={gamificationLoading}
        />

        <Card>
          <CardHeader>
            <CardTitle>Privacy &amp; Your Data</CardTitle>
            <CardDescription>
              Preview and download a JSON copy of complaints submitted from your account.
              Only complaint records submitted from your account are included.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={handlePreviewExport}
                disabled={!user?.uid || exportLoading || exporting}>
                {exportLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {exportLoading ? 'Preparing preview…' : 'Preview my data'}
              </Button>
              <Button type="button" onClick={handleDownloadExport}
                disabled={!Array.isArray(exportRecords) || exporting || exportLoading}>
                {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {exporting ? 'Exporting…' : 'Download JSON'}
              </Button>
            </div>

            {Array.isArray(exportRecords) && (
              <div className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  Preview: {exportRecords.length} complaint{exportRecords.length === 1 ? '' : 's'}
                </p>
                {exportRecords.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    There are no complaints associated with your account yet.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-3 overflow-y-auto">
                    {exportRecords.map((record) => (
                      <div key={record.id} className="rounded-md bg-gray-50 p-3 text-sm dark:bg-gray-900">
                        <p className="font-medium text-gray-900 dark:text-white">
                          {record.complaintId} · {record.category || 'Uncategorized'}
                        </p>
                        <p className="mt-1 text-gray-700 dark:text-gray-300">{record.title}</p>
                        <p className="mt-1 text-gray-500 dark:text-gray-400">
                          Status: {record.status || 'Unknown'} · Submitted: {record.createdAt || 'Unavailable'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1 text-xs text-gray-500 dark:text-gray-400">
              <p>Export activity is recorded for security auditing. The audit stores only the export format, record count, and timestamp.</p>
              <p>Complaint records are retained according to applicable municipal and platform requirements. To request deletion, contact the municipal administrator through the app. Some records may need to be retained for legal or operational reasons.</p>
            </div>
          </CardContent>
        </Card>
        {/* Personal Information Form Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{t('profilePersonalInformation')}</CardTitle>
            {isDirty && (
              <span
                role="status"
                className="text-xs font-medium text-amber-700 dark:text-amber-400"
              >
                Unsaved changes
              </span>
            )}
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="fullName">{t('fullName')}</Label>
                <Input
                  id="fullName"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  disabled={loading}
                  aria-invalid={errors.name ? 'true' : undefined}
                  aria-describedby={errors.name ? 'fullName-error' : undefined}
                />
                {errors.name && (
                  <p
                    id="fullName-error"
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">{t('email')}</Label>
                <Input
                  id="email"
                  value={email}
                  disabled
                  className="bg-gray-50 dark:bg-gray-800/50"
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label htmlFor="phone">{t('phoneNumber')}</Label>
                <Input
                  id="phone"
                  placeholder={t('profilePhonePlaceholder')}
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  disabled={loading}
                  aria-invalid={errors.phone ? 'true' : undefined}
                  aria-describedby={errors.phone ? 'phone-error' : undefined}
                />
                {errors.phone && (
                  <p
                    id="phone-error"
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.phone}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="address">{t('address')}</Label>
                <Input
                  id="address"
                  placeholder={t('profileAddressPlaceholder')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={loading}
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  className="gap-2"
                  disabled={saving || loading}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}

                  {saving ? t('saving') : t('saveChanges')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Notification Preferences Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BellRing className="h-5 w-5 text-primary-600 dark:text-primary-400" />
              {t('profileNotificationPreferences')}
            </CardTitle>

            <CardDescription>
              {t('profileNotificationDescription')}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Sound notifications */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-100 bg-gray-50/50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {t('profileSoundNotifications')}
                </p>

                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {t('profileSoundDescription')}
                </p>
              </div>

              <PreferenceSwitch
                label={t('profileSoundNotifications')}
                checked={preferences.sound}
                onChange={(value) =>
                  handlePreferenceChange('sound', value)
                }
                disabled={preferencesLoading || updatingPreference !== null}
              />
            </div>

            {/* Browser push notifications */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-100 bg-gray-50/50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {t('profileBrowserPush')}
                </p>

                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {t('profileBrowserPushDescription')}
                </p>

                {permissionStatus === 'denied' && (
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                    {t('profileBrowserPermissionBlocked')}
                  </p>
                )}

                {permissionStatus === 'unsupported' && (
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                    {t('profileBrowserPushUnsupported')}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {requestingPush && (
                  <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
                )}

                <PreferenceSwitch
                  label={t('profileBrowserPush')}
                  checked={preferences.push}
                  onChange={handlePushPreferenceChange}
                  disabled={
                    preferencesLoading ||
                    requestingPush ||
                    updatingPreference !== null ||
                    permissionStatus === 'unsupported'
                  }
                />
              </div>
            </div>

            {/* Email digest notifications */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-100 bg-gray-50/50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {t('profileEmailDigest')}
                </p>

                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {t('profileEmailDigestDescription')}
                </p>
              </div>

              <PreferenceSwitch
                label={t('profileEmailDigest')}
                checked={preferences.emailDigest}
                onChange={(value) =>
                  handlePreferenceChange('emailDigest', value)
                }
                disabled={preferencesLoading || updatingPreference !== null}
              />
            </div>

            {preferencesLoading && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t('profileLoadingPreferences')}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
