import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Printer } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Session } from '@/features/auth/session'
import { ApiError, errorMessage } from '@/shared/api/client'
import { Button, Dialog, Input } from '@/shared/ui'
import { printingApi, printingKeys, type PrintJobStatus } from './printing.api'
import { ReceiptPreview } from './receipt-preview'

type PrintRequest = { version: string; reason?: string }

export function ReceiptPrintControl({
  invoiceId,
  disabled = false,
  latestStatus,
  showStatus = true,
}: {
  invoiceId: string
  disabled?: boolean
  latestStatus?: PrintJobStatus
  showStatus?: boolean
}) {
  const { employee, access } = useOutletContext<Session>()
  const client = useQueryClient()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [monitor, setMonitor] = useState(false)
  const flight = useRef(false)
  const previewKey = ['private', employee.id, 'receipt-preview', invoiceId] as const
  const preview = useQuery({
    queryKey: previewKey,
    queryFn: ({ signal }) => printingApi.previewReceipt(invoiceId, signal),
    enabled: open || monitor,
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => {
      const status = query.state.data?.latestStatus
      return monitor && !query.state.error && query.state.dataUpdateCount < 10 &&
        (!status || status === 'PENDING' || status === 'PROCESSING') ? 3000 : false
    },
  })
  const print = useMutation({
    mutationFn: ({ version, reason }: PrintRequest) => reason === undefined
      ? printingApi.printReceipt(invoiceId, version)
      : printingApi.reprintReceipt(invoiceId, { reason, previewVersion: version }),
    retry: false,
    onSuccess: (job) => {
      setUncertain(false)
      setReason('')
      setOpen(false)
      setMonitor(showStatus && (job.status === 'PENDING' || job.status === 'PROCESSING'))
      client.setQueryData<typeof preview.data>(previewKey, (current) => current && {
        ...current,
        canPrintOriginal: false,
        latestStatus: job.status,
      })
      void client.invalidateQueries({ queryKey: previewKey })
      void client.invalidateQueries({ queryKey: printingKeys.jobs(employee.id) })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'RECEIPT_CHANGED') void preview.refetch()
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429) {
        setUncertain(true)
      }
    },
    onSettled: () => { flight.current = false },
  })

  if (!access.has('/invoices_read')) return null

  const firstPrint = preview.data?.canPrintOriginal === true
  const canPrint = firstPrint ? access.has('/invoices_create') : access.has('/receipts_reprint')
  const status = preview.data?.latestStatus ?? latestStatus
  const blocked = status === 'PENDING' || status === 'PROCESSING' || status === 'REQUIRES_REVIEW'
  const title = t('receipt.preview.title')

  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled && !uncertain}
        onClick={() => setOpen(true)}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
        {title}
      </Button>
      {showStatus && print.isSuccess && !open && (
        <p role="status" className="text-xs text-muted-foreground">
          {t(`receipt.status.${status ?? print.data.status}`)}
          {!print.data.deviceId && ` ${t('precheck.noPrinter')}`}
        </p>
      )}
      <Dialog
        open={open}
        onClose={() => { if (!print.isPending) setOpen(false) }}
        showCloseButton={!print.isPending}
        label={title}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (flight.current) return
            const fresh = !preview.isFetching && !preview.isError ? preview.data : undefined
            const maySubmit = fresh && canPrint && !blocked && !disabled &&
              (firstPrint || reason.trim().length >= 3)
            const request = uncertain ? print.variables : maySubmit && {
              version: fresh.version,
              reason: firstPrint ? undefined : reason.trim(),
            }
            if (!request) return
            flight.current = true
            print.mutate(request)
          }}
        >
          <h2 className="pr-8 text-lg font-semibold">{title}</h2>
          {preview.isPending && <p role="status">{t('receipt.preview.loading')}</p>}
          {preview.isError && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">{errorMessage(preview.error)}</p>
              <Button type="button" variant="outline" onClick={() => void preview.refetch()}>{t('common.retry')}</Button>
            </div>
          )}
          {preview.data && <ReceiptPreview payload={preview.data.payload} />}
          {blocked && <p role="status" className="text-sm text-muted-foreground">{t(`receipt.status.${status}`)}</p>}
          {((preview.data && canPrint && !firstPrint && !blocked) ||
            (uncertain && print.variables?.reason !== undefined)) && (
            <label className="block space-y-1.5 text-sm">
              <span>{t('receipt.reason')}</span>
              <Input
                value={reason}
                minLength={3}
                maxLength={500}
                required
                disabled={print.isPending || uncertain}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          )}
          {print.isError && (
            <p role="alert" className="text-sm text-destructive">
              {print.error instanceof ApiError && print.error.code === 'RECEIPT_CHANGED'
                ? t('receipt.preview.changed')
                : errorMessage(print.error)}
            </p>
          )}
          {uncertain && <p className="text-sm text-muted-foreground">{t('receipt.uncertain')}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={print.isPending} onClick={() => setOpen(false)}>
              {t('common.close')}
            </Button>
            {(uncertain || (preview.data && canPrint && !blocked)) && (
              <Button
                type="submit"
                isLoading={print.isPending}
                disabled={!uncertain && (preview.isFetching || preview.isError || (!firstPrint && reason.trim().length < 3))}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                {t(uncertain ? 'common.retry' : firstPrint ? 'receipt.preview.print' : 'receipt.confirmReprint')}
              </Button>
            )}
          </div>
        </form>
      </Dialog>
    </div>
  )
}
