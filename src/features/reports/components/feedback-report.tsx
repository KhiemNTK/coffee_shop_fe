import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '@/shared/lib/format'
import { useQuery } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router-dom'
import { z } from 'zod'
import { ArrowRight, MessageSquare, RefreshCw, Star } from 'lucide-react'
import type { Session } from '../../auth/session'
import { apiGet, errorMessage } from '../../../shared/api/client'
import { Badge, Button, cn } from '../../../shared/ui'
import { buttonVariants } from '@/shared/ui/button-variants'
import { Pagination } from '../../../shared/ui/pagination'

const summarySchema = z.object({
  total: z.number(),
  averageRating: z.number().nullable(),
  ratings: z.array(z.object({ rating: z.number(), count: z.number() })),
})
const feedbackPageSchema = z.object({
  list: z.array(
    z.object({
      id: z.string(),
      rating: z.number(),
      comment: z.string().nullable(),
      createdAt: z.string(),
      resolvedAt: z.string().nullable().optional(),
      invoice: z.object({ invoiceNumber: z.string() }),
    }),
  ),
  totalPages: z.number(),
  totalItems: z.number(),
  currentPage: z.number(),
})

const ratings = [5, 4, 3, 2, 1] as const

export function FeedbackReport({ from, to, onAdvancePeriod }: {
  from: string
  to: string
  onAdvancePeriod: () => boolean
}) {
  const { t, i18n } = useTranslation()
  const { employee } = useOutletContext<Session>()
  const [page, setPage] = useState(1)
  const [rating, setRating] = useState('')
  const period = new URLSearchParams({ from, to })
  const summary = useQuery({
    queryKey: ['private', employee.id, 'feedback-summary', from, to],
    queryFn: ({ signal }) =>
      apiGet(
        `/orders/takeaway/feedback/summary?${period}`,
        summarySchema,
        signal,
        true,
      ),
  })
  const feedback = useQuery({
    queryKey: [
      'private',
      employee.id,
      'feedback-history',
      from,
      to,
      rating,
      page,
    ],
    staleTime: 0,
    queryFn: ({ signal }) =>
      apiGet(
        `/orders/takeaway/feedback?${period}&page=${page}&itemPerPage=20${rating ? `&rating=${rating}` : ''}`,
        feedbackPageSchema,
        signal,
        true,
      ),
  })

  const isFetching = summary.isFetching || feedback.isFetching
  const summaryData = summary.data
  const average = summaryData?.averageRating
  const numberFormat = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 })

  function selectRating(value: string) {
    setRating(value)
    setPage(1)
  }

  function refresh() {
    if (onAdvancePeriod()) {
      setPage(1)
      return
    }
    void summary.refetch()
    void feedback.refetch()
  }

  return (
    <section className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{t('feedbackReport.title')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('feedbackReport.periodNote')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" disabled={isFetching} onClick={refresh}>
              <RefreshCw className={cn('size-4', isFetching && 'animate-spin')} aria-hidden="true" />
              {t('common.refresh')}
            </Button>
            <Link to="/staff/reconciliation?tab=feedback" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {t('feedbackReport.openCases')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </header>
        {summary.isError ? (
          <p role="alert" className="mt-4 text-sm text-destructive">{errorMessage(summary.error)}</p>
        ) : !summaryData ? (
          <p role="status" className="mt-4 text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : (
          <div className="mt-5 grid overflow-hidden rounded-lg border border-border @min-[40rem]:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)]">
            <div className="flex flex-col justify-center gap-2 bg-muted/35 p-4 sm:p-5">
              <p className="text-sm font-medium text-muted-foreground">{t('feedbackReport.average')}</p>
              <div className="flex items-baseline gap-2">
                <strong className="text-3xl font-bold tabular-nums">{average == null ? '—' : numberFormat.format(average)}</strong>
                <span className="text-sm text-muted-foreground">/ 5</span>
              </div>
              <p className="text-sm text-muted-foreground">{t('feedbackReport.count', { count: summaryData.total })}</p>
            </div>
            <dl className="grid gap-2 p-4 sm:px-5">
              {ratings.map((value) => {
                const count = summaryData.ratings.find((item) => item.rating === value)?.count ?? 0
                const share = summaryData.total > 0 ? (count / summaryData.total) * 100 : 0
                return (
                  <div key={value} className="grid grid-cols-[max-content_minmax(0,1fr)_minmax(5ch,auto)] items-center gap-3 text-sm">
                    <dt className="tabular-nums">{t('feedbackReport.stars', { count: value })}</dt>
                    <dd className="contents">
                      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <div className="h-full rounded-full bg-amber-500" style={{ width: `${share}%` }} />
                      </div>
                      <span className="text-right tabular-nums text-muted-foreground">{numberFormat.format(count)}</span>
                    </dd>
                  </div>
                )
              })}
            </dl>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:px-5">
          <h3 className="text-base font-semibold">{t('feedbackReport.history')}</h3>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t('feedbackReport.ratingFilter')}</span>
            <select className="min-h-10 rounded-md border border-border bg-background px-3" value={rating} onChange={(event) => selectRating(event.target.value)}>
              <option value="">{t('common.all')}</option>
              {ratings.map((value) => <option key={value} value={value}>{t('feedbackReport.stars', { count: value })}</option>)}
            </select>
          </label>
        </div>
        {feedback.isError ? (
          <p role="alert" className="p-4 text-sm text-destructive sm:px-5">{errorMessage(feedback.error)}</p>
        ) : feedback.isPending ? (
          <p role="status" className="p-4 text-sm text-muted-foreground sm:px-5">{t('common.loading')}</p>
        ) : feedback.data.list.length ? (
          <ul className="divide-y divide-border">
            {feedback.data.list.map((item) => (
              <li key={item.id} className="space-y-2 p-4 text-sm sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <strong className="[overflow-wrap:anywhere]">{item.invoice.invoiceNumber}</strong>
                    <Badge variant="outline">
                      <Star className="size-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                      {t('feedbackReport.stars', { count: item.rating })}
                    </Badge>
                    {item.rating <= 2 && item.resolvedAt !== undefined && (
                      <Badge variant={item.resolvedAt ? 'success' : 'warning'}>
                        {t(item.resolvedAt ? 'feedbackReport.resolved' : 'feedbackReport.pending')}
                      </Badge>
                    )}
                  </div>
                  <time dateTime={item.createdAt} className="text-xs tabular-nums text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </time>
                </div>
                <p className={cn('whitespace-pre-wrap [overflow-wrap:anywhere]', !item.comment && 'text-muted-foreground')}>
                  {item.comment || t('feedbackReport.noComment')}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 p-8 text-center text-sm">
            <MessageSquare className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">{t(rating ? 'feedbackReport.noMatching' : 'feedbackReport.empty')}</p>
            {rating && <Button variant="outline" size="sm" onClick={() => selectRating('')}>{t('feedbackReport.clearFilter')}</Button>}
          </div>
        )}
        {(page > 1 || (feedback.data?.totalPages ?? 0) > 1) && (
          <div className="border-t border-border px-4 sm:px-5">
            <Pagination page={page} totalPages={feedback.data?.totalPages ?? 0} onPage={setPage} disabled={feedback.isFetching} />
          </div>
        )}
      </section>
    </section>
  )
}
