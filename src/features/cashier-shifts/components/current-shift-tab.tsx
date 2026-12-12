import { formatDateTime, formatPrice } from '@/shared/lib/format'
import { useRef, useState } from 'react'
import { z } from 'zod'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Coins, CreditCard, Lock, Plus, RefreshCw, Send, Unlock, Wallet } from 'lucide-react'
import { ApiError, errorMessage } from '../../../shared/api/client'
import { moneySchema } from '../../../shared/api/money'
import { decimalAmount, minorAmount } from '../../../shared/lib/money'
import { pendingIntentKey, readPendingIntent, writePendingIntent, isPendingIntentExpired, type PendingIntent } from '../../../shared/api/pending-intent'
import {
  addCashMovement,
  cancelCurrentExpenseRequest,
  closeCashierShift,
  getCashFunds,
  getCurrentShift,
  getCurrentShiftExpenseRequests,
  openCashierShift,
  type CashierShift,
} from '../cashier-shifts.api'
import {
  Badge,
  ApiErrorAlert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Input,
  Textarea,
  cn,
} from '../../../shared/ui'

const cashCommandSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('OPEN'), fundId: z.string().min(1), startingCash: z.string().min(1) }),
  // Legacy recovery commands remain visible, but cannot infer a new shift target.
  z.object({ kind: z.literal('CLOSE'), expectedShiftId: z.string().min(1).optional(), reportedEndingCash: z.string().min(1), closingNote: z.string() }),
  z.object({ kind: z.literal('MOVEMENT'), expectedShiftId: z.string().min(1).optional(), type: z.enum(['INCOME', 'EXPENSE']), amount: z.string().min(1), description: z.string().min(1) }),
])
type CashCommand = z.infer<typeof cashCommandSchema>

interface CurrentShiftTabProps {
  employeeId: string
  canOpen: boolean
  canClose: boolean
  canTransact: boolean
  canCreateHandover: boolean
  onOpenCreateHandover: (shiftId?: string) => void
  onError: (msg: string) => void
  onSuccess: (msg: string) => void
}

export function CurrentShiftTab({
  employeeId,
  canOpen,
  canClose,
  canTransact,
  canCreateHandover,
  onOpenCreateHandover,
  onError,
  onSuccess,
}: CurrentShiftTabProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const recoveryKey = pendingIntentKey(employeeId, 'cashier-shift.command')
  const [submitted, setSubmitted] = useState(() => readPendingIntent(recoveryKey, cashCommandSchema))
  const flight = useRef(false)

  // Opening shift state
  const [openingFundId, setOpeningFundId] = useState('')
  const [openingCash, setOpeningCash] = useState('0')

  // Closing shift state
  const [reportedEndingCash, setReportedEndingCash] = useState('')
  const [closingNote, setClosingNote] = useState('')
  const [closeReview, setCloseReview] = useState<{
    payload: Extract<CashCommand, { kind: 'CLOSE' }>
    expectedCash: string | null
  } | null>(null)

  // Cash movement state
  const [movementType, setMovementType] = useState<'INCOME' | 'EXPENSE'>(
    'INCOME',
  )
  const [movementAmount, setMovementAmount] = useState('')
  const [movementDesc, setMovementDesc] = useState('')
  const [showMovementForm, setShowMovementForm] = useState(false)
  const [lastClosedShift, setLastClosedShift] = useState<CashierShift | null>(null)

  // Queries
  const currentShiftQuery = useQuery({
    queryKey: ['private', employeeId, 'cashier-shift', 'current'],
    queryFn: ({ signal }) => getCurrentShift(signal),
  })

  const cashFundsQuery = useQuery({
    queryKey: ['private', 'funds', 'cash', employeeId],
    queryFn: ({ signal }) => getCashFunds(signal),
    enabled:
      canOpen &&
      currentShiftQuery.isSuccess &&
      (!currentShiftQuery.data || currentShiftQuery.data.status === 'CLOSED'),
  })
  const selectedOpeningFund = cashFundsQuery.data?.find(fund => fund.id === openingFundId)
  const canSubmitOpen = cashFundsQuery.isSuccess && !cashFundsQuery.isFetching &&
    Boolean(selectedOpeningFund && !selectedOpeningFund.shiftBlocker)
  const hasAvailableFund = cashFundsQuery.data?.some(fund => !fund.shiftBlocker)

  const currentExpensesQuery = useQuery({
    queryKey: ['private', 'cashier-shift', 'current', 'expenses', employeeId, currentShiftQuery.data?.id],
    queryFn: ({ signal }) =>
      getCurrentShiftExpenseRequests({ page: 1, itemPerPage: 20 }, signal),
    enabled: canTransact && currentShiftQuery.data?.status === 'OPEN',
  })

  // Mutations
  const command = useMutation({
    mutationFn: async ({ payload, idempotencyKey }: PendingIntent<CashCommand>) => {
      if (payload.kind === 'OPEN') return openCashierShift(payload.fundId, payload.startingCash, idempotencyKey)
      if (!payload.expectedShiftId) throw new ApiError(409, 'CASHIER_SHIFT_CHANGED')
      return payload.kind === 'CLOSE'
        ? closeCashierShift(payload.expectedShiftId, payload.reportedEndingCash, payload.closingNote, idempotencyKey)
        : addCashMovement(payload.expectedShiftId, payload.type, payload.amount, payload.description, idempotencyKey)
    },
    onSuccess: (data, { payload }) => {
      if (payload.kind === 'CLOSE' && 'status' in data && data.status === 'CLOSED') setLastClosedShift(data)
      sessionStorage.removeItem(recoveryKey)
      setSubmitted(null)
      onSuccess(payload.kind === 'OPEN' ? 'Mở ca thu ngân thành công!'
        : payload.kind === 'CLOSE' ? 'Đã đóng ca và chốt sổ tiền mặt an toàn!'
          : 'expenseRequest' in data && data.expenseRequest ? 'Đã gửi phiếu chi chờ phê duyệt; chưa trừ quỹ.' : 'Đã tiếp nhận yêu cầu thu / chi tiền mặt!')
      setReportedEndingCash(''); setClosingNote(''); setMovementAmount(''); setMovementDesc(''); setShowMovementForm(false)
    },
    onError: (err, intent) => {
      onError(errorMessage(err))
      if (!intent.uncertain && err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
        sessionStorage.removeItem(recoveryKey)
        setSubmitted(null)
      } else {
        const unresolved = { ...intent, uncertain: true }
        setSubmitted(unresolved)
        try { writePendingIntent(recoveryKey, unresolved) }
        catch { onError('Không lưu được trạng thái chưa xác nhận. Không đóng tab; liên hệ quản lý để đối soát.') }
      }
    },
    onSettled: () => {
      flight.current = false
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cashier-shift'] })
      void queryClient.invalidateQueries({ queryKey: ['private', 'funds'] })
      void queryClient.invalidateQueries({ queryKey: ['private', 'cashier-shift', 'current', 'expenses'] })
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cashier-shifts'] })
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'expense-requests'] })
    },
  })

  function submitCommand(payload: CashCommand) {
    if (flight.current || (payload.kind === 'OPEN' ? !canOpen : payload.kind === 'CLOSE' ? !canClose : !canTransact)) return
    if (!submitted && (!currentShiftQuery.isSuccess || currentShiftQuery.isFetching)) { onError('Đang kiểm tra trạng thái ca. Chờ tải xong trước khi gửi giao dịch mới.'); return }
    if (submitted && isPendingIntentExpired(submitted)) { onError('Yêu cầu quá thời hạn phục hồi. Liên hệ quản lý để đối soát, không tạo giao dịch khác.'); return }
    const intent = submitted ?? { payload, createdAt: Date.now(), idempotencyKey: crypto.randomUUID() }
    if (intent.payload.kind !== 'OPEN' && !intent.payload.expectedShiftId) {
      onError(t('error.legacyCashCommand'))
      return
    }
    try { writePendingIntent(recoveryKey, intent) }
    catch { onError('Không lưu được yêu cầu phục hồi. Chưa gửi giao dịch; kiểm tra bộ nhớ trình duyệt.'); return }
    flight.current = true
    setSubmitted(intent)
    command.mutate(intent)
  }

  const cancelMyExpenseMutation = useMutation({
    mutationFn: (id: string) => cancelCurrentExpenseRequest(id),
    onSuccess: () => {
      onSuccess('Đã hủy phiếu yêu cầu chi tiền!')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'expense-requests'] })
      void queryClient.invalidateQueries({
        queryKey: ['private', 'cashier-shift', 'current', 'expenses'],
      })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  if (submitted) {
    const payload = submitted.payload
    const missingShift = payload.kind !== 'OPEN' && !payload.expectedShiftId
    const amount = payload.kind === 'OPEN' ? payload.startingCash : payload.kind === 'CLOSE' ? payload.reportedEndingCash : payload.amount
    return <section aria-label="Phục hồi giao dịch ca" className="space-y-3 border-l-4 border-amber-500 p-4">
      <h2 className="text-base font-semibold">{payload.kind === 'OPEN' ? 'Mở ca' : payload.kind === 'CLOSE' ? 'Đóng ca' : 'Thu / chi tiền mặt'} · {formatPrice(amount)}</h2>
      <p role="status">{command.isPending ? 'Đang xác nhận giao dịch…' : 'Chưa xác nhận được kết quả. Giữ nguyên yêu cầu trước khi thực hiện giao dịch khác.'}</p>
      {payload.kind === 'MOVEMENT' && <p>{payload.type} · {payload.description}</p>}
      {command.error && <p role="alert">{errorMessage(command.error)}</p>}
      {missingShift ? <p role="alert">{t('error.legacyCashCommand')}</p>
        : isPendingIntentExpired(submitted) ? <p role="alert">Yêu cầu đã quá thời hạn phục hồi an toàn. Liên hệ quản lý để đối soát.</p>
        : <Button disabled={command.isPending} onClick={() => submitCommand(payload)}><RefreshCw size={16} aria-hidden="true" />Kiểm tra lại cùng yêu cầu</Button>}
    </section>
  }

  if (currentShiftQuery.isError) return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm">
    <p>{errorMessage(currentShiftQuery.error)}</p><Button variant="outline" disabled={currentShiftQuery.isFetching} onClick={() => void currentShiftQuery.refetch()}>Kiểm tra lại ca</Button>
  </div>

  if (currentShiftQuery.isLoading) {
    return (
      <Card>
        <CardContent role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
          <RefreshCw className="size-4 animate-spin text-primary" aria-hidden="true" />
          Đang kiểm tra trạng thái ca thu ngân...
        </CardContent>
      </Card>
    )
  }

  const shift = lastClosedShift?.id === currentShiftQuery.data?.id ? lastClosedShift : currentShiftQuery.data ?? lastClosedShift
  const expectedCash = shift?.reconciliation?.actualEndingCash ?? shift?.actualEndingCash ?? null
  const parsedEndingCash = moneySchema.safeParse(reportedEndingCash)
  const comparedCash = closeReview ? closeReview.expectedCash : expectedCash
  const countedCash = closeReview?.payload.reportedEndingCash ?? (parsedEndingCash.success ? parsedEndingCash.data : null)
  const difference = comparedCash !== null && countedCash !== null
    ? minorAmount(countedCash) - minorAmount(comparedCash)
    : null
  const differenceLabel = difference === null ? t('cash.amountUnavailable')
    : difference === 0n ? t('cash.balanced')
      : t(difference < 0n ? 'cash.shortage' : 'cash.surplus', {
        amount: formatPrice(decimalAmount(difference < 0n ? -difference : difference)),
      })

  if (!shift || shift.status === 'CLOSED') {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {shift?.status === 'CLOSED' && (
          <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-base">
                  Ca làm việc vừa kết thúc
                </h3>
                <p className="text-sm mt-0.5 opacity-90">
                  Đóng lúc:{' '}
                  {formatDateTime(shift.closedAt ?? shift.openedAt)}
                  {' • '}Tiền thực kiểm:{' '}
                  {formatPrice(shift.reportedEndingCash || '0')}
                </p>
              </div>
              {canCreateHandover && (
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => onOpenCreateHandover(shift.id)}
                  className="gap-2"
                >
                  <Send className="w-4 h-4" />
                  Bàn giao két cho ca mới
                </Button>
              )}
            </div>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Unlock className="w-5 h-5 text-emerald-500" />
              Bắt đầu ca thu ngân mới
            </CardTitle>
          </CardHeader>
          <CardContent>
            {canOpen ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!openingFundId) {
                    onError('Vui lòng chọn quỹ tiền mặt cho ca')
                    return
                  }
                  if (!canSubmitOpen) return
                  submitCommand({ kind: 'OPEN', fundId: openingFundId, startingCash: openingCash })
                }}
                className="flex w-full max-w-lg flex-col gap-4"
              >
                {cashFundsQuery.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(cashFundsQuery.error)}{' '}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void cashFundsQuery.refetch()}
                    >
                      Thử tải quỹ
                    </Button>
                  </p>
                )}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="shift-opening-fund" className="text-sm font-medium">
                    Chọn quỹ tiền mặt ban đầu *
                  </label>
                  <select
                    id="shift-opening-fund"
                    disabled={
                      cashFundsQuery.isPending || cashFundsQuery.isError
                    }
                    value={openingFundId}
                    onChange={(e) => setOpeningFundId(e.target.value)}
                    className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm"
                    required
                  >
                    <option value="">-- Chọn quỹ tiền mặt --</option>
                    {cashFundsQuery.data?.map((f) => (
                      <option key={f.id} value={f.id} disabled={Boolean(f.shiftBlocker)}>
                        {f.name} (Số dư hiện tại: {formatPrice(f.balance)})
                        {f.shiftBlocker && ` · ${t(f.shiftBlocker === 'OPEN_SHIFT' ? 'cash.fundInUse' : 'cash.fundHandoverPending')}`}
                      </option>
                    ))}
                  </select>
                  {cashFundsQuery.isSuccess && !hasAvailableFund && (
                    <p role="status" className="text-sm text-muted-foreground">{t('cash.noAvailableFunds')}</p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="shift-opening-cash" className="text-sm font-medium">
                    Số tiền đầu ca (VND) *
                  </label>
                  <Input
                    id="shift-opening-cash"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={openingCash}
                    onChange={(e) => setOpeningCash(e.target.value)}
                    placeholder="Ví dụ: 1000000"
                    required
                  />
                  <span className="text-xs text-muted-foreground">
                    Quy đổi: {formatPrice(openingCash || '0')}
                  </span>
                </div>

                <Button
                  type="submit"
                  variant="default"
                  disabled={
                    command.isPending ||
                    !canSubmitOpen
                  }
                  className="w-full mt-2"
                >
                  {command.isPending
                    ? 'Đang mở ca...'
                    : 'Xác nhận mở ca thu ngân'}
                </Button>
              </form>
            ) : (
              <div className="text-sm text-muted-foreground">
                Bạn không có đủ quyền mở ca thu ngân và xem quỹ. Vui lòng liên
                hệ quản lý.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  const reconciliation = shift.reconciliation
  const unavailable = t('cash.amountUnavailable')
  const metrics = [
    {
      label: 'Tiền mặt dự kiến trong két',
      value: expectedCash === null ? unavailable : formatPrice(expectedCash),
      note: expectedCash === null ? null : 'Đã tính các khoản thu, chi và hoàn tiền trong ca',
      icon: Wallet,
      primary: true,
    },
    {
      label: 'Tiền quỹ đầu ca',
      value: formatPrice(shift.startingCash),
      note: shift.fund?.name ? `Quỹ: ${shift.fund.name}` : null,
      icon: Unlock,
    },
    {
      label: 'Doanh thu tiền mặt',
      value: reconciliation?.cashSales === undefined ? unavailable : formatPrice(reconciliation.cashSales),
      note: reconciliation?.paidInvoiceCount === undefined ? null : `${reconciliation.paidInvoiceCount} hóa đơn đã thanh toán`,
      refund: reconciliation?.cashRefundAmount,
      icon: Coins,
    },
    {
      label: 'Doanh thu chuyển khoản/thẻ',
      value: reconciliation?.nonCashSales === undefined ? unavailable : formatPrice(reconciliation.nonCashSales),
      icon: CreditCard,
    },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <dl aria-label="Tổng quan ca thu ngân" className="grid grid-cols-2 gap-2.5 @min-[51rem]:grid-cols-4 sm:gap-3">
        {metrics.map(({ label, value, note, refund, icon: Icon, primary }) => (
          <div key={label} className={cn(
            'flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-xs sm:p-4',
            primary && 'border-primary/25 bg-primary/5',
          )}>
            <dt className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium leading-snug text-muted-foreground">
              <span className={cn(
                'grid size-7 shrink-0 place-items-center rounded-lg bg-muted',
                primary && 'bg-primary/10 text-primary',
              )}>
                <Icon size={15} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 basis-24">{label}</span>
            </dt>
            <dd className={cn(
              'text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl',
              primary && 'text-primary',
            )}>{value}</dd>
            {note && <dd className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{note}</dd>}
            {refund && minorAmount(refund) > 0n && (
              <dd className="text-xs leading-relaxed text-rose-800 dark:text-rose-300">Chi hoàn tiền: {formatPrice(refund)}</dd>
            )}
          </div>
        ))}
      </dl>

      {/* Transactions / Cash Movements & Expense Requests */}
      <div className="grid min-w-0 gap-4 @min-[54rem]:grid-cols-2">
        {/* Movement creation */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border/70 p-4 sm:p-5">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base leading-snug">
              <Coins className="size-4 shrink-0 text-primary" aria-hidden="true" />
              Ghi nhận Thu / Chi tiền mặt tại két
            </CardTitle>
            {canTransact && (
              <Button
                variant="outline"
                size="sm"
                aria-expanded={showMovementForm}
                className="min-h-10"
                onClick={() => setShowMovementForm(!showMovementForm)}
              >
                {!showMovementForm && <Plus size={16} aria-hidden="true" />}
                {showMovementForm ? 'Thu gọn' : 'Thêm giao dịch'}
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {showMovementForm ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitCommand({ kind: 'MOVEMENT', expectedShiftId: shift.id, type: movementType, amount: movementAmount, description: movementDesc })
                }}
                className="flex flex-col gap-4"
              >
                <div className="grid gap-2 @min-[24rem]:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={movementType === 'INCOME'}
                    onClick={() => setMovementType('INCOME')}
                    className={cn(
                      'min-h-10 min-w-0 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                      movementType === 'INCOME'
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-400'
                        : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    + Nộp thêm vào két (INCOME)
                  </button>
                  <button
                    type="button"
                    aria-pressed={movementType === 'EXPENSE'}
                    onClick={() => setMovementType('EXPENSE')}
                    className={cn(
                      'min-h-10 min-w-0 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                      movementType === 'EXPENSE'
                        ? 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-400'
                        : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    - Chi tiền từ két (EXPENSE)
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="shift-movement-amount" className="text-xs font-medium">Số tiền (VND) *</label>
                  <Input
                    id="shift-movement-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={movementAmount}
                    onChange={(e) => setMovementAmount(e.target.value)}
                    placeholder="Ví dụ: 100000"
                    required
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="shift-movement-description" className="text-xs font-medium">
                    Lý do / Diễn giải *
                  </label>
                  <Input
                    id="shift-movement-description"
                    maxLength={500}
                    value={movementDesc}
                    onChange={(e) => setMovementDesc(e.target.value)}
                    placeholder="Ví dụ: Mua đá lạnh khẩn cấp..."
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={command.isPending}
                  className="mt-1"
                >
                  {command.isPending
                    ? 'Đang ghi nhận...'
                    : 'Lưu giao dịch'}
                </Button>
              </form>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Ghi nhận tiền nộp thêm vào két hoặc khoản chi trong ca.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Current Shift Expense Requests Tracker */}
        <Card>
          <CardHeader className="border-b border-border/70 p-4 sm:p-5">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base leading-snug">
              <span className="flex min-w-0 items-center gap-2">
                <Wallet className="size-4 shrink-0 text-primary" aria-hidden="true" />
                Phiếu chi tiền chờ duyệt của ca
              </span>
              <Badge variant="outline" className="text-xs">
                {canTransact && currentExpensesQuery.isSuccess ? currentExpensesQuery.data.totalItems : '—'} phiếu
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {!canTransact ? <p className="text-sm text-muted-foreground">{t('cash.expensesAccessRequired')}</p>
            : currentExpensesQuery.isError ? <div className="space-y-3 py-3">
              <ApiErrorAlert error={currentExpensesQuery.error} />
              <Button variant="outline" size="sm" disabled={currentExpensesQuery.isFetching} onClick={() => void currentExpensesQuery.refetch()}>
                <RefreshCw size={16} aria-hidden="true" />{t('common.retry')}
              </Button>
            </div> : currentExpensesQuery.isPending ? (
              <div className="text-xs text-muted-foreground py-4 text-center">
                Đang tải...
              </div>
            ) : (currentExpensesQuery.data?.list.length || 0) === 0 ? (
              <p className="flex items-start gap-2.5 rounded-lg bg-muted/45 p-3 text-sm leading-snug text-muted-foreground">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                Không có phiếu chi nào đang chờ duyệt trong ca này.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-border">
                {currentExpensesQuery.data?.list.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground [overflow-wrap:anywhere]">
                        {req.description}
                      </p>
                      <span className="text-muted-foreground">
                        {formatPrice(req.amount)} •{' '}
                        {formatDateTime(req.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          req.status === 'APPROVED'
                            ? 'success'
                            : req.status === 'PENDING'
                              ? 'warning'
                              : 'outline'
                        }
                      >
                        {req.status === 'PENDING'
                          ? 'Chờ duyệt'
                          : req.status === 'APPROVED'
                            ? 'Đã duyệt'
                            : req.status}
                      </Badge>
                      {req.status === 'PENDING' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => cancelMyExpenseMutation.mutate(req.id)}
                          disabled={cancelMyExpenseMutation.isPending}
                          className="h-7 px-2 text-rose-500 hover:text-rose-600"
                        >
                          Hủy
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Close Shift Section */}
      {canClose && (
        <Card>
          <CardHeader className="border-b border-border/70 p-4 sm:p-5">
            <CardTitle className="flex items-center gap-2 text-base leading-snug">
              <Lock className="size-4 shrink-0 text-primary" aria-hidden="true" />
              Đóng ca thu ngân & Kiểm đếm tiền mặt
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!parsedEndingCash.success) {
                  onError(t('cash.invalidAmount'))
                  return
                }
                setCloseReview({ payload: { kind: 'CLOSE', expectedShiftId: shift.id, reportedEndingCash: parsedEndingCash.data, closingNote: closingNote.trim() }, expectedCash })
              }}
              className="grid min-w-0 gap-4 @min-[48rem]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] @min-[48rem]:gap-x-5"
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor="shift-closing-cash" className="text-sm font-medium">
                  Số tiền kiểm đếm thực tế cuối ca (VND) *
                </label>
                <Input
                  id="shift-closing-cash"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  aria-describedby="shift-closing-difference"
                  value={reportedEndingCash}
                  onChange={(e) => setReportedEndingCash(e.target.value)}
                  placeholder="Ví dụ: 2500000"
                  className="min-h-11 tabular-nums"
                  required
                />
                {parsedEndingCash.success && (
                  <span className="text-xs text-muted-foreground">Quy đổi: {formatPrice(parsedEndingCash.data)}</span>
                )}
              </div>

              <div className="min-w-0 space-y-3 self-start rounded-xl border border-border bg-muted/40 p-4 @min-[48rem]:col-start-2 @min-[48rem]:row-span-2 @min-[48rem]:row-start-1">
                <dl className="space-y-1">
                  <dt className="text-xs font-medium text-muted-foreground">{t('cash.expectedCash')}</dt>
                  <dd className="text-xl font-bold tabular-nums [overflow-wrap:anywhere]">
                    {expectedCash === null ? t('cash.amountUnavailable') : formatPrice(expectedCash)}
                  </dd>
                </dl>
                <p id="shift-closing-difference" role="status" className={cn(
                  'rounded-md border border-border bg-card px-3 py-2 text-sm font-semibold',
                  difference === null ? 'text-muted-foreground'
                    : difference === 0n ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-800 dark:text-amber-300',
                )}>{differenceLabel}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{t('cash.closePrerequisites')}</p>
                <Button type="button" variant="outline" size="sm" disabled={currentShiftQuery.isFetching} onClick={() => {
                  void currentShiftQuery.refetch()
                  if (canTransact) void currentExpensesQuery.refetch()
                }}><RefreshCw size={16} aria-hidden="true" />{t('cash.refreshReconciliation')}</Button>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="shift-closing-note" className="text-sm font-medium">
                  {t('cash.closingNote')}
                </label>
                <Textarea
                  id="shift-closing-note"
                  maxLength={500}
                  aria-describedby="shift-closing-note-hint"
                  value={closingNote}
                  onChange={(e) => setClosingNote(e.target.value)}
                  placeholder="Ghi chú chênh lệch tiền mặt, bàn giao tiền lẻ..."
                  rows={2}
                />
                <p id="shift-closing-note-hint" className="text-xs text-muted-foreground">{t('cash.closingNoteHint')}</p>
              </div>

              <div className="flex justify-end border-t border-border pt-3 @min-[48rem]:col-span-2">
                <Button
                  type="submit"
                  variant="outline"
                  disabled={command.isPending || currentShiftQuery.isFetching}
                  className="min-h-11 w-full sm:w-auto"
                >
                  {command.isPending ? 'Đang chốt ca...' : t('cash.reviewClose')}
                </Button>
              </div>
            </form>
            <Dialog open={closeReview !== null} onClose={() => setCloseReview(null)}>
              <DialogHeader>
                <DialogTitle>{t('cash.confirmClose')}</DialogTitle>
                <DialogDescription>{t('cash.closeReviewHint')}</DialogDescription>
              </DialogHeader>
              {closeReview && <>
                <dl className="space-y-3 rounded-xl border border-border bg-muted/35 p-4 text-sm">
                  <div className="flex flex-wrap justify-between gap-2"><dt>{t('cash.expectedCash')}</dt><dd className="font-semibold">{closeReview.expectedCash !== null ? formatPrice(closeReview.expectedCash) : t('cash.amountUnavailable')}</dd></div>
                  <div className="flex flex-wrap justify-between gap-2"><dt>{t('cash.countedCash')}</dt><dd className="font-semibold">{formatPrice(closeReview.payload.reportedEndingCash)}</dd></div>
                  <div><dt className="text-muted-foreground">{t('cash.closingNote')}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{closeReview.payload.closingNote || t('cash.noClosingNote')}</dd></div>
                </dl>
                <p className="mt-4 font-semibold">{differenceLabel}</p>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setCloseReview(null)}>{t('cash.backToCount')}</Button>
                  <Button variant="destructive" disabled={command.isPending || currentShiftQuery.isFetching} onClick={() => {
                    const payload = closeReview.payload
                    setCloseReview(null)
                    submitCommand(payload)
                  }}>{t('cash.confirmClose')}</Button>
                </DialogFooter>
              </>}
            </Dialog>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
