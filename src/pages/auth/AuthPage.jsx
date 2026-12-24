
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Flag, Eye, EyeOff, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { useLanguage } from '@/contexts/LanguageContext'
import toast from 'react-hot-toast'
import {
  recordLoginFailure,
  resetLoginProtection,
} from '@/utils/loginProtection'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function getAuthErrorMessage(err, t, defaultMessage) {
  const code = err?.code || ''

  if (
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password'
  ) {
    return t('authInvalidCredentials')
  }
  if (code === 'auth/email-already-in-use') {
    return t('authEmailAlreadyExists')
  }
  if (code === 'auth/invalid-email') {
    return t('authInvalidEmail')
  }
  if (
    code === 'auth/weak-password' ||
    code === 'auth/password-does-not-meet-requirements'
  ) {
    return t('authPasswordTooShort')
  }
  if (code === 'auth/too-many-requests') {
    return t('authTooManyAttempts')
  }
  if (code === 'auth/network-request-failed') {
    return t('authNetworkError')
  }
  if (
    code === 'auth/invalid-api-key' ||
    code.startsWith('auth/api-key-not-valid') ||
    code === 'auth/configuration-not-found' ||
    code === 'auth/operation-not-allowed'
  ) {
    return 'Firebase authentication is not properly configured for this environment.'
  }

  return defaultMessage
}

export function AuthPage() {
  const { login, register, resetPassword } = useAuth()
  const { t, language, setLanguage } = useLanguage()
  const navigate = useNavigate()

  const [role, setRole] = useState('citizen')
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [retrySeconds, setRetrySeconds] = useState(0)

  useEffect(() => {
    setEmailError('')
    if (mode !== 'signin') {
      const reset = resetLoginProtection()
      setFailedAttempts(reset.failedAttempts)
      setRetrySeconds(0)
    }
  }, [mode])

  useEffect(() => {
    if (retrySeconds <= 0) return undefined
    const timer = window.setTimeout(() => {
      setRetrySeconds((remaining) => Math.max(0, remaining - 1))
    }, 1_000)
    return () => window.clearTimeout(timer)
  }, [retrySeconds])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return
    if (mode === 'signin' && retrySeconds > 0) return

    const trimmedEmail = email.trim()

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      const msg = !trimmedEmail ? t('authEnterEmail') : t('authInvalidEmail')
      setEmailError(msg)
      toast.error(msg)
      return
    }

    setEmailError('')

    if (mode === 'reset') {
      setSubmitting(true)

      try {
        await resetPassword(trimmedEmail)
        toast.success(t('authResetEmailSent'))
        setMode('signin')
        setPassword('')
      } catch (err) {
        toast.error(getAuthErrorMessage(err, t, t('authResetEmailError')))
      } finally {
        setSubmitting(false)
      }

      return
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        toast.error(t('authEnterName'))
        return
      }

      if (password.length < 6) {
        toast.error(t('authPasswordTooShort'))
        return
      }

      if (password !== confirmPassword) {
        toast.error(t('authPasswordsMismatch'))
        return
      }
    }

    const trimmedName = name.trim()

    setSubmitting(true)

    try {
      if (mode === 'signin') {
        const user = await login(trimmedEmail, password)
        const reset = resetLoginProtection()
        setFailedAttempts(reset.failedAttempts)
        setRetrySeconds(0)

        if (role === 'citizen' && user.role !== 'citizen') {
          toast.error(t('authNotCitizen'))
          setSubmitting(false)
          return
        }

        if (role === 'admin' && user.role !== 'admin') {
          toast.error(t('authNotAdmin'))
          setSubmitting(false)
          return
        }

        if (role === 'officer' && user.role !== 'officer') {
          toast.error('This account does not have field officer access')
          setSubmitting(false)
          return
        }

        const targetRoute =
          user.role === 'admin'
            ? '/admin/dashboard'
            : user.role === 'officer'
              ? '/officer'
              : '/dashboard'
        navigate(targetRoute)
      } else {
        await register({ name: trimmedName, email: trimmedEmail, password, role })
        navigate('/dashboard')
      }
    } catch (err) {
      if (err?.code === 'auth/session-changed') return

      if (
        mode === 'signin' &&
        ['auth/user-not-found', 'auth/invalid-credential', 'auth/wrong-password'].includes(err?.code)
      ) {
        const next = recordLoginFailure({ failedAttempts })
        setFailedAttempts(next.failedAttempts)
        setRetrySeconds(Math.ceil(next.retryDelayMs / 1_000))
      }

      toast.error(getAuthErrorMessage(err, t, t('authSomethingWentWrong')))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white dark:from-gray-950 dark:to-gray-900 flex items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md"
      >
        {/* Language Switcher */}
        <div className="flex justify-end mb-4">
          <div
            className="flex items-center gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1"
            aria-label={t('language')}
          >
            <button
              type="button"
              onClick={() => setLanguage('en')}
              aria-pressed={language === 'en'}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
                language === 'en'
                  ? 'bg-white text-primary-600 shadow-sm dark:bg-gray-900 dark:text-primary-400'
                  : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              EN
            </button>

            <button
              type="button"
              onClick={() => setLanguage('hi')}
              aria-pressed={language === 'hi'}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
                language === 'hi'
                  ? 'bg-white text-primary-600 shadow-sm dark:bg-gray-900 dark:text-primary-400'
                  : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              हिंदी
            </button>
          </div>
        </div>

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-primary-600 shadow-lg shadow-primary-600/20 mb-4">
            <Flag className="h-6 w-6 text-white" />
          </div>

          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            CivicConnect
          </h1>

          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {role === 'admin'
              ? t('authAdministratorPortal')
              : t('authCitizenPortal')}
          </p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1 mb-4">
              <button
                type="button"
                onClick={() => {
                  setRole('citizen')
                  setEmail('')
                  setPassword('')
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${
                  role === 'citizen'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {t('authCitizen')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRole('officer')
                  setMode('signin')
                  setEmail('')
                  setPassword('')
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${
                  role === 'officer'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                Officer
              </button>

              <button
                type="button"
                onClick={() => {
                  setRole('admin')
                  setMode('signin')
                  setEmail('')
                  setPassword('')
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${
                  role === 'admin'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {t('authAdministrator')}
              </button>
            </div>

            <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
              <button
                type="button"
                onClick={() => setMode('signin')}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${
                  mode === 'signin'
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {t('authSignIn')}
              </button>

              {role === 'citizen' && (
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  {t('authSignUp')}
                </button>
              )}
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-2">
                  <Label htmlFor="name">{t('authName')}</Label>
                  <Input
                    id="name"
                    placeholder={t('authFullNamePlaceholder')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              )}

              {mode === 'reset' && (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t('authResetDescription')}
                </p>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">{t('email')}</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    const next = e.target.value
                    setEmail(next)
                    if (emailError && EMAIL_REGEX.test(next.trim())) {
                      setEmailError('')
                    }
                  }}
                  aria-invalid={emailError ? 'true' : undefined}
                  aria-describedby={emailError ? 'email-error' : undefined}
                  required
                />
                {emailError && (
                  <p
                    id="email-error"
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {emailError}
                  </p>
                )}
              </div>

              {mode !== 'reset' && (
                <div className="space-y-2">
                  <Label htmlFor="password">{t('authPassword')}</Label>

                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={t('authPasswordPlaceholder')}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? t('authHidePassword')
                          : t('authShowPassword')
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signin' && role !== 'admin' && (
                <div className="flex justify-end -mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset')
                      setPassword('')
                    }}
                    className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
                  >
                    {t('authForgotPassword')}
                  </button>
                </div>
              )}

              {mode === 'signup' && (
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">
                    {t('authConfirmPassword')}
                  </Label>

                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder={t('authConfirmPasswordPlaceholder')}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowConfirmPassword(!showConfirmPassword)
                      }
                      aria-label={
                        showConfirmPassword
                          ? t('authHidePassword')
                          : t('authShowPassword')
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="w-full gap-2 h-11"
                disabled={submitting || (mode === 'signin' && retrySeconds > 0)}
              >
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}

                {mode === 'signin' && retrySeconds > 0
                  ? t('pleaseWaitSeconds').replace('{seconds}', retrySeconds)
                  : mode === 'signin'
                    ? t('authSignIn')
                    : mode === 'signup'
                      ? t('authCreateAccount')
                      : t('authSendResetLink')}
              </Button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className="w-full text-center text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                >
                  {t('authBackToSignIn')}
                </button>
              )}

              {role === 'admin' && (
                <p className="text-xs text-center text-gray-400 dark:text-gray-500 mt-4">
                  {t('authAdminAccountNotice')}
                </p>
              )}
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  )
}
