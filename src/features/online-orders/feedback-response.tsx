import { useTranslation } from 'react-i18next'
import type { PublicFeedback } from '@/features/online-orders/feedback'
import { formatStoreDateTime } from '@/shared/lib/store-time'

export function FeedbackResponse({ feedback, heading }: { feedback: PublicFeedback; heading?: string }) {
  const { t } = useTranslation()
  const title = heading ?? t('feedback.title')
  return (
    <section
      aria-label={title}
      className="space-y-2 border-t border-border py-4 text-sm"
    >
      <h3 className="font-semibold">{title}</h3>
      <p>{t('feedback.rating', { rating: feedback.rating })}</p>
      {feedback.comment && <p className="break-words whitespace-pre-wrap">{feedback.comment}</p>}
      <p>
        {t(
          feedback.resolvedAt
            ? 'feedback.resolved'
            : feedback.rating <= 2
              ? 'feedback.pending'
              : 'takeaway.feedbackThanks',
        )}
      </p>
      {feedback.resolvedAt && (
        <>
          <p className="text-xs text-muted-foreground">
            {formatStoreDateTime(feedback.resolvedAt)}
          </p>
          {feedback.customerReply && (
            <blockquote className="break-words whitespace-pre-wrap border-l-2 border-primary pl-3">
              {feedback.customerReply}
            </blockquote>
          )}
        </>
      )}
    </section>
  )
}
