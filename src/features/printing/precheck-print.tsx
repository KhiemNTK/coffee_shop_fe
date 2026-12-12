import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, Printer } from 'lucide-react'
import type { Session } from '@/features/auth/session'
import { ApiError, errorMessage } from '@/shared/api/client'
import { Button, Dialog } from '@/shared/ui/index'
import { printingApi, printingKeys, type CreatePrecheckDto } from '@/features/printing/printing.api'
import { ReceiptPreview } from './receipt-preview'

export function PrecheckPrint({
  input,
  disabled = false,
}: {
  input: CreatePrecheckDto
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const client = useQueryClient()
  const flight = useRef(false)
  const [open, setOpen] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const preview = useQuery({
    queryKey: ['private', employee.id, 'precheck-preview', input],
    queryFn: ({ signal }) => printingApi.previewPrecheck(input, signal),
    enabled: open && !disabled,
    gcTime: 0,
    retry: false,
  })
  const print = useMutation({
    mutationFn: printingApi.createPrecheck,
    retry: false,
    onSuccess: () => {
      setUncertain(false)
      setOpen(false)
      void client.invalidateQueries({ queryKey: printingKeys.jobs(employee.id) })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'PRECHECK_CHANGED') void preview.refetch()
      setUncertain(
        (previous) =>
          previous ||
          !(
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            error.status !== 408 &&
            error.status !== 429
          ),
      )
    },
    onSettled: () => {
      flight.current = false
    },
  })
  if (!access.has('/invoices_create')) return null
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled && !uncertain}
        onClick={() => {
          if (!uncertain) print.reset()
          setOpen(true)
        }}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
        {t(uncertain ? 'precheck.retry' : 'precheck.preview')}
      </Button>
      <Dialog
        open={open}
        onClose={() => { if (!print.isPending) setOpen(false) }}
        showCloseButton={!print.isPending}
        label={t('precheck.preview')}
      >
        <div className="space-y-4">
          <h2 className="pr-8 text-lg font-semibold">{t('precheck.preview')}</h2>
          {preview.isFetching && !uncertain && <p role="status">{t('receipt.preview.loading')}</p>}
          {preview.isError && !uncertain && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">{errorMessage(preview.error)}</p>
              <Button type="button" variant="outline" onClick={() => void preview.refetch()}>{t('common.retry')}</Button>
            </div>
          )}
          {preview.data && !uncertain && <ReceiptPreview payload={preview.data.payload} />}
          {print.isError && (
            <p role="alert" className="text-sm text-destructive">
              {print.error instanceof ApiError && print.error.code === 'PRECHECK_CHANGED'
                ? t('receipt.preview.changed')
                : errorMessage(print.error)}
            </p>
          )}
          {uncertain && <p className="text-sm text-muted-foreground">{t('precheck.uncertain')}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={print.isPending} onClick={() => setOpen(false)}>
              {t('common.close')}
            </Button>
            <Button
              type="button"
              isLoading={print.isPending}
              disabled={!uncertain && (disabled || !preview.data || preview.isFetching || preview.isError)}
              onClick={() => {
                if (flight.current) return
                const request = uncertain
                  ? print.variables
                  : preview.data && { ...input, previewVersion: preview.data.version }
                if (!request) return
                flight.current = true
                print.mutate(request)
              }}
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {t(uncertain ? 'precheck.retry' : 'precheck.print')}
            </Button>
          </div>
        </div>
      </Dialog>
      {print.isSuccess && (
        <p role="status" className="max-w-sm text-muted-foreground">
          {t('precheck.queued')}
          {!print.data.deviceId && ` ${t('precheck.noPrinter')}`}
        </p>
      )}
    </div>
  )
}
