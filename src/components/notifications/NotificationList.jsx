import { formatRelativeTime } from '@/utils/relativeTime'

export function NotificationItem({
  notification,
  icon = '🔔',
  onClick,
  interactive = Boolean(onClick),
  useButton = false,
  actions = null,
}) {
  const cardClassName = `w-full text-left flex items-start gap-4 p-4 rounded-xl border transition-colors ${
    interactive
      ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950'
      : ''
  } ${
    !notification.read
      ? 'bg-primary-50/50 dark:bg-primary-900/10 border-primary-200 dark:border-primary-800'
      : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800'
  }`

  const content = (
    <>
      <span className="text-xl shrink-0 mt-0.5" aria-hidden="true">
        {icon}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p
            className={`text-sm font-medium ${
              !notification.read
                ? 'text-gray-900 dark:text-white'
                : 'text-gray-700 dark:text-gray-300'
            }`}
          >
            {notification.title}
          </p>

          <span className="text-xs text-gray-400 dark:text-gray-500 shrink-0 whitespace-nowrap">
            {formatRelativeTime(notification.createdAt)}
          </span>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          {notification.message}
        </p>

        {notification.issueId && (
          <p className="text-xs font-mono text-primary-600 dark:text-primary-400 mt-1">
            {notification.issueId}
          </p>
        )}

        {actions}
      </div>
    </>
  )

  if (useButton && interactive) {
    return (
      <button
        type="button"
        onClick={() => onClick?.(notification)}
        aria-label={`${notification.title}: ${notification.message}`}
        className={cardClassName}
      >
        {content}
      </button>
    )
  }

  return (
    <div
      onClick={interactive ? () => onClick?.(notification) : undefined}
      className={cardClassName}
    >
      {content}
    </div>
  )
}

export function NotificationList({
  notifications,
  getIcon,
  onItemClick,
  isItemInteractive,
  useButton = false,
  renderActions,
}) {
  return (
    <div className="space-y-3">
      {notifications.map((notification) => {
        const interactive = isItemInteractive
          ? isItemInteractive(notification)
          : Boolean(onItemClick)
        return (
          <NotificationItem
            key={notification.id}
            notification={notification}
            icon={getIcon ? getIcon(notification) : '🔔'}
            onClick={onItemClick}
            interactive={interactive}
            useButton={useButton}
            actions={renderActions ? renderActions(notification) : null}
          />
        )
      })}
    </div>
  )
}
