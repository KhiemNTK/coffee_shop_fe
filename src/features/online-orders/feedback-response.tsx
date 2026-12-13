import { MessageCircle, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PublicFeedback } from '@/features/online-orders/feedback'
import { formatStoreDateTime } from '@/shared/lib/store-time'
import { Badge, cn } from '@/shared/ui'

export function FeedbackResponse({ feedback, heading }: { feedback: PublicFeedback; heading?: string }) {
  const { t } = useTranslation()
  const title = heading ?? t('feedback.title')
  const resolvedAt = feedback.resolvedAt
  const reply = resolvedAt ? feedback.customerReply?.trim() : undefined
  const comment = feedback.comment?.trim()
  const awaitingReview = !resolvedAt && feedback.rating <= 2
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="min-w-0 font-semibold">{title}</h3>
        <div className="flex shrink-0 items-center gap-2">
          <span className="sr-only">{t('feedback.rating', { rating: feedback.rating })}</span>
          <span aria-hidden="true" className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map(value => (
              <Star
                key={value}
                size={16}
                className={value <= feedback.rating
                  ? 'fill-current text-amber-600 dark:text-amber-400'
                  : 'text-muted-foreground/45'}
              />
            ))}
          </span>
          <span aria-hidden="true" className="text-sm font-semibold tabular-nums">{feedback.rating}/5</span>
        </div>
      </div>

      {(comment || reply) && (
        <div className={cn('mt-4 grid gap-3 sm:gap-4', comment && reply && 'md:grid-cols-2')}>
          {comment && (
            <p className="min-w-0 rounded-lg bg-muted/45 p-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:p-4">
              {comment}
            </p>
          )}
          {reply && resolvedAt && (
            <div className="min-w-0 rounded-lg border border-primary/15 bg-primary/5 p-3 sm:p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <MessageCircle size={16} aria-hidden="true" className="shrink-0" />
                  {t('feedback.replyHeading')}
                </h4>
                <time dateTime={resolvedAt} className="text-xs text-muted-foreground">
                  {formatStoreDateTime(resolvedAt)}
                </time>
              </div>
              <blockquote className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                {reply}
              </blockquote>
            </div>
          )}
        </div>
      )}

      {(awaitingReview || (resolvedAt && !reply)) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant={resolvedAt ? 'secondary' : 'warning'}>
            {t(resolvedAt ? 'feedback.resolved' : 'feedback.pending')}
          </Badge>
          {resolvedAt && (
            <time dateTime={resolvedAt} className="text-xs text-muted-foreground">
              {formatStoreDateTime(resolvedAt)}
            </time>
          )}
        </div>
      )}
    </section>
  )
}
