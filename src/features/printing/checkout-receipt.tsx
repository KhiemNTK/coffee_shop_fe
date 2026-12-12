import { useQuery } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Printer, RefreshCw } from 'lucide-react'
import type { Session } from '@/features/auth/session'
import { Button } from '@/shared/ui/index'
import { printingApi, printingKeys } from '@/features/printing/printing.api'

import { ReceiptPrintControl } from './receipt-print-control'

export function CheckoutReceipt({ invoiceId }: { invoiceId: string }) {
  const { employee, access } = useOutletContext<Session>()
  const { t } = useTranslation()
  const canRead = access.has('/print-jobs_read')
  const canPreview = access.has('/invoices_read')
  const key = [...printingKeys.jobs(employee.id), 'receipt', invoiceId] as const
  const jobs = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      printingApi.getJobs({ invoiceId, type: 'RECEIPT', itemPerPage: 1 }, signal),
    enabled: canRead,
    staleTime: 0,
    // shortcut: stop polling after ten reads; use manual refresh during longer printer outages.
    refetchInterval: (query) => {
      const latest = query.state.data?.list[0]
      return !query.state.error &&
        query.state.dataUpdateCount < 10 &&
        (!latest || latest.status === 'PENDING' || latest.status === 'PROCESSING')
        ? 3000
        : false
    }
  })
  const job = jobs.data?.list[0]

  if (!canRead && !canPreview) return null

  return (
    <section
      aria-label={t('receipt.title')}
      className="mb-4 space-y-3 border-t border-border pt-4 text-left text-sm"
    >
      {canRead && <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Printer className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p role="status" className="min-w-0 break-words">
            {job
              ? t(`receipt.status.${job.status}`)
              : t(
                  jobs.isPending
                    ? 'receipt.checking'
                    : jobs.isError
                      ? 'receipt.unavailable'
                      : 'receipt.waiting'
                )}
          </p>
        </div>
        <Button
            type="button"
            variant="ghost"
            size="icon"
            title={t('receipt.refresh')}
            aria-label={t('receipt.refresh')}
            disabled={jobs.isFetching}
            onClick={() => void jobs.refetch()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>}
      <ReceiptPrintControl invoiceId={invoiceId} latestStatus={job?.status} showStatus={!canRead} />
    </section>
  )
}
