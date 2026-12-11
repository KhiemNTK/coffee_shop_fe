import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '@/shared/api/client'
import { Button, Input } from '@/shared/ui'
import { findVoucherRecipients, issueDirectVoucher, voucherKeys } from './vouchers.api'

export function DirectVoucherForm({ campaignId, employeeId, onIssued }: {
  campaignId: string
  employeeId: string
  onIssued: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [email, setEmail] = useState('')
  const [searchedEmail, setSearchedEmail] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [reason, setReason] = useState('')
  const recipients = useQuery({
    queryKey: [...voucherKeys.staff(employeeId), 'recipients', searchedEmail],
    queryFn: ({ signal }) => findVoucherRecipients(searchedEmail, signal),
    enabled: Boolean(searchedEmail),
    retry: false,
    gcTime: 0,
  })
  const issue = useMutation({
    mutationFn: (request: Parameters<typeof issueDirectVoucher>[1]) => issueDirectVoucher(campaignId, request),
    retry: false,
    onSuccess: ({ customerId }) => {
      void client.invalidateQueries({ queryKey: voucherKeys.wallet(customerId) })
      setCustomerId('')
      setReason('')
      onIssued()
    },
  })
  const found = recipients.data ?? []

  return <div className="space-y-4 rounded-xl border border-border p-4">
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      if (!email.trim() || issue.isPending) return
      if (searchedEmail === email.trim()) void recipients.refetch()
      else setSearchedEmail(email.trim())
    }}>
      <label className="min-w-0 flex-1 space-y-1 text-sm">
        <span>{t('voucher.recipientEmail')}</span>
        <Input type="email" autoComplete="off" required maxLength={254} value={email} disabled={issue.isPending} onChange={event => {
          setEmail(event.target.value)
          setSearchedEmail('')
          setCustomerId('')
          issue.reset()
        }} />
      </label>
      <Button type="submit" variant="outline" disabled={recipients.isFetching || issue.isPending}>{t('voucher.findRecipient')}</Button>
    </form>
    {recipients.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(recipients.error)}</p>}
    {recipients.isSuccess && found.length === 0 && <p role="status" className="text-sm">{t('voucher.noRecipient')}</p>}
    {found.length > 0 && <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      if (issue.isPending || recipients.isFetching || reason.trim().length < 2 || !found.some(row => row.id === customerId)) return
      issue.mutate({ customerId, reason, idempotencyKey: crypto.randomUUID() })
    }}>
      <fieldset disabled={issue.isPending} className="grid gap-3">
        <label className="flex min-w-0 flex-col gap-1 text-sm">
          {t('voucher.selectRecipient')}
          <select required className="min-h-11 w-full rounded-md border border-input bg-background px-3" value={customerId} onChange={event => { setCustomerId(event.target.value); issue.reset() }}>
            <option value="">{t('voucher.selectRecipient')}</option>
            {found.map(row => <option key={row.id} value={row.id}>{row.email}{found.length > 1 ? ` · ${row.id}` : ''}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>{t('voucher.reason')}</span>
          <Input required minLength={2} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
      </fieldset>
      <Button type="submit" isLoading={issue.isPending} disabled={!customerId || reason.trim().length < 2 || recipients.isFetching || recipients.isError}>{t('voucher.confirmDirect')}</Button>
    </form>}
    {issue.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(issue.error)}</p>}
    {issue.isSuccess && <p role="status" className="text-sm">{t('voucher.directRecorded')}</p>}
  </div>
}
