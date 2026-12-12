import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ApiError, errorMessage } from '@/shared/api/client'
import { Button, Textarea, cn } from '@/shared/ui'
import {
  customerOrderDetailKey,
  submitCustomerOrderFeedback,
  type getCustomerOrder,
} from './customer-orders.api'

type CustomerOrder = Awaited<ReturnType<typeof getCustomerOrder>>

export function CustomerOrderFeedback({
  customerId,
  orderId,
  invoiceId,
  invoiceNumber,
}: {
  customerId: string
  orderId: string
  invoiceId: string
  invoiceNumber?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const formId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [rating, setRating] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  useEffect(() => {
    if (expanded) heading.current?.focus()
  }, [expanded])
  const queryKey = customerOrderDetailKey(customerId, orderId)
  const feedback = useMutation({
    mutationFn: ({ rating, comment }: { rating: number; comment: string }) =>
      submitCustomerOrderFeedback(customerId, orderId, invoiceId, rating, comment),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey, exact: true })
      client.setQueryData<CustomerOrder>(queryKey, current => current && ({
        ...current,
        feedback: [...current.feedback.filter(item => item.id !== result.id), result],
        feedbackEligibleInvoiceIds: current.feedbackEligibleInvoiceIds.filter(id => id !== invoiceId),
      }))
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'TAKEAWAY_FEEDBACK_ALREADY_EXISTS') {
        void client.invalidateQueries({ queryKey, exact: true })
      }
    },
  })

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-label={t('takeaway.feedbackHeading')}>
      {invoiceNumber && <p className="mb-2 font-mono text-xs text-muted-foreground">{invoiceNumber}</p>}
      {!expanded ? (
        <Button variant="outline" type="button" onClick={() => setExpanded(true)}>
          <Star size={16} aria-hidden="true" />
          {t('takeaway.feedbackHeading')}
        </Button>
      ) : (
        <form
          className="max-w-xl space-y-4"
          onSubmit={event => {
            event.preventDefault()
            if (rating !== null && !feedback.isPending) feedback.mutate({ rating, comment })
          }}
        >
          <h3 ref={heading} tabIndex={-1} className="font-semibold">{t('takeaway.feedbackHeading')}</h3>
          <fieldset disabled={feedback.isPending} className="space-y-2">
            <legend className="text-sm text-muted-foreground">{t('takeaway.rating')}</legend>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {[1, 2, 3, 4, 5].map(value => (
                <label key={value} className="cursor-pointer">
                  <input
                    type="radio"
                    name={formId}
                    checked={rating === value}
                    onChange={() => setRating(value)}
                    aria-label={t('feedback.rating', { rating: value })}
                    className="peer sr-only"
                  />
                  <span className={cn(
                    'grid size-11 place-items-center rounded-lg border border-border text-muted-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-primary',
                    rating !== null && value <= rating && 'border-amber-300 bg-amber-100 text-amber-800',
                  )}>
                    <Star size={20} aria-hidden="true" className={rating !== null && value <= rating ? 'fill-current' : undefined} />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-comment`} className="text-sm font-medium">
              {t('customer.feedbackCommentOptional')}
            </label>
            <Textarea
              id={`${formId}-comment`}
              value={comment}
              maxLength={500}
              disabled={feedback.isPending}
              onChange={event => setComment(event.target.value)}
            />
          </div>
          {feedback.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(feedback.error)}</p>}
          <Button type="submit" disabled={rating === null} isLoading={feedback.isPending}>
            {t('takeaway.sendFeedback')}
          </Button>
        </form>
      )}
    </section>
  )
}
