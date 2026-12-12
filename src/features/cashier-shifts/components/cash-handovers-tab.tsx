import { formatDate, formatDateTime, formatPrice } from '@/shared/lib/format'
import { useEffect, useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CreditCard,
  ClipboardCheck,
  Clock3,
  FileText,
  ListFilter,
  Plus,
  Eye,
  RefreshCw,
} from 'lucide-react'
import { errorMessage } from '../../../shared/api/client'
import {
  approveCashHandover,
  cancelCashHandover,
  createCashHandover,
  getAllCashHandovers,
  getFunds,
  getMyClosedShifts,
  getMyCashHandovers,
  getOverdueCashHandovers,
  registerBankDeposit,
  rejectCashHandover,
  settleCashHandover,
  type CashHandover,
  type CashHandoverStatus,
  type Fund,
} from '../cashier-shifts.api'
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  cn,
} from '../../../shared/ui'
import { Pagination } from '../../../shared/ui/pagination'

const EMPTY_HANDOVERS: CashHandover[] = []
const EMPTY_FUNDS: Fund[] = []

interface CashHandoversTabProps {
  employeeId: string
  canCreateHandover: boolean
  canReadHandovers: boolean
  canReadFunds: boolean
  canReviewHandover: boolean
  canSettleHandover: boolean
  isCreateModalOpen: boolean
  setIsCreateModalOpen: (open: boolean) => void
  createHandoverShiftId: string
  setCreateHandoverShiftId: (id: string) => void
  onError: (msg: string) => void
  onSuccess: (msg: string) => void
}

export function CashHandoversTab({
  employeeId,
  canCreateHandover,
  canReadHandovers,
  canReadFunds,
  canReviewHandover,
  canSettleHandover,
  isCreateModalOpen,
  setIsCreateModalOpen,
  createHandoverShiftId,
  setCreateHandoverShiftId,
  onError,
  onSuccess,
}: CashHandoversTabProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [nowTimestamp, setNowTimestamp] = useState(() => Date.now())
  useEffect(() => {
    const updateTime = () => {
      if (!document.hidden) setNowTimestamp(Date.now())
    }
    const timer = window.setInterval(updateTime, 60_000)
    document.addEventListener('visibilitychange', updateTime)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', updateTime)
    }
  }, [])

  const [requestedView, setHandoverViewMode] = useState<'ALL' | 'MINE' | 'OVERDUE'>(canReadHandovers ? 'ALL' : 'MINE')
  const handoverViewMode = !canReadHandovers ? 'MINE' : requestedView === 'MINE' && !canCreateHandover ? 'ALL' : requestedView
  const [page, setPage] = useState(1)
  const [closedShiftPage, setClosedShiftPage] = useState(1)
  const [handoverStatusFilter, setHandoverStatusFilter] = useState<CashHandoverStatus | 'ALL'>('ALL')
  const [selectedHandover, setSelectedHandover] = useState<CashHandover | null>(null)

  // Local Modal States
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false)
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false)
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false)
  const [isRegisterDeposit, setIsRegisterDeposit] = useState(false)

  // Modal Form States
  const [approveNote, setApproveNote] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [settleBankRef, setSettleBankRef] = useState('')
  const [settleEvidenceRef, setSettleEvidenceRef] = useState('')

  // Create Handover Form States
  const [createHandoverDestFundId, setCreateHandoverDestFundId] = useState('')
  const [createHandoverRetained, setCreateHandoverRetained] = useState('0')
  const [createHandoverNote, setCreateHandoverNote] = useState('')

  // Queries
  const handoversQuery = useQuery({
    queryKey: ['private', employeeId, 'cash-handovers', handoverViewMode, handoverStatusFilter, page],
    refetchInterval: handoverViewMode === 'OVERDUE' ? 60_000 : false,
    queryFn: ({ signal }) => {
      if (handoverViewMode === 'MINE') {
        return getMyCashHandovers({ page, itemPerPage: 50, status: handoverStatusFilter === 'ALL' ? undefined : handoverStatusFilter }, signal)
      }
      if (handoverViewMode === 'OVERDUE') {
        return getOverdueCashHandovers({ page, itemPerPage: 50 }, signal)
      }
      return getAllCashHandovers(
        {
          page,
          itemPerPage: 50,
          status: handoverStatusFilter === 'ALL' ? undefined : handoverStatusFilter,
        },
        signal,
      )
    },
  })

  const fundsQuery = useQuery({
    queryKey: ['private', 'funds', 'all-for-selection', employeeId],
    queryFn: ({ signal }) => getFunds({ page: 1, itemPerPage: 100 }, signal),
    enabled: isCreateModalOpen && canReadFunds,
  })
  const closedShiftsQuery = useQuery({
    queryKey: ['private', employeeId, 'cashier-shifts', 'mine-closed', closedShiftPage],
    queryFn: ({ signal }) => getMyClosedShifts(closedShiftPage, signal),
    enabled: isCreateModalOpen && canCreateHandover,
  })

  const handoversList = handoversQuery.data?.list ?? EMPTY_HANDOVERS
  const fundsList = fundsQuery.data?.list ?? EMPTY_FUNDS
  const selectedClosedShift = closedShiftsQuery.data?.list.find(shift => shift.id === createHandoverShiftId)

  // KPI Metrics
  const handoverKpi = useMemo(() => {
    let pendingCount = 0
    let overdueCount = 0
    let needDepositCount = 0
    let settledCount = 0

    for (const h of handoversList) {
      if (h.status === 'PENDING') pendingCount++
      if (
        h.status === 'APPROVED' &&
        h.settlementStatus === 'PENDING' &&
        h.settlementDueAt &&
        new Date(h.settlementDueAt).getTime() < nowTimestamp
      ) {
        overdueCount++
      }
      if (h.status === 'APPROVED' && h.settlementStatus === 'PENDING') {
        needDepositCount++
      }
      if (h.settlementStatus === 'SETTLED') {
        settledCount++
      }
    }

    return { pendingCount, overdueCount, needDepositCount, settledCount }
  }, [handoversList, nowTimestamp])

  // Mutations
  const createHandoverMutation = useMutation({
    mutationFn: () =>
      createCashHandover({
        shiftId: createHandoverShiftId,
        destinationFundId: createHandoverDestFundId,
        retainedCash: createHandoverRetained,
        note: createHandoverNote,
      }),
    onSuccess: () => {
      onSuccess('Lập biên bản bàn giao két tiền mặt thành công!')
      setIsCreateModalOpen(false)
      setCreateHandoverShiftId('')
      setCreateHandoverDestFundId('')
      setCreateHandoverRetained('0')
      setCreateHandoverNote('')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-list'] })
      void queryClient.invalidateQueries({ queryKey: ['private', 'funds'] })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  const approveHandoverMutation = useMutation({
    mutationFn: () => {
      if (!selectedHandover) throw new Error('Chưa chọn biên bản bàn giao')
      return approveCashHandover(selectedHandover.id, approveNote)
    },
    onSuccess: () => {
      onSuccess('Phê duyệt biên bản bàn giao thành công!')
      setIsApproveModalOpen(false)
      setSelectedHandover(null)
      setApproveNote('')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-list'] })
      void queryClient.invalidateQueries({ queryKey: ['private', 'funds'] })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  const rejectHandoverMutation = useMutation({
    mutationFn: () => {
      if (!selectedHandover) throw new Error('Chưa chọn biên bản bàn giao')
      return rejectCashHandover(selectedHandover.id, rejectReason)
    },
    onSuccess: () => {
      onSuccess('Đã từ chối biên bản bàn giao két!')
      setIsRejectModalOpen(false)
      setSelectedHandover(null)
      setRejectReason('')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-list'] })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  const settleHandoverMutation = useMutation({
    mutationFn: () => {
      if (!selectedHandover) throw new Error('Chưa chọn biên bản bàn giao')
      const payload = { bankReference: settleBankRef, evidenceReference: settleEvidenceRef }
      if (isRegisterDeposit) {
        return registerBankDeposit(selectedHandover.id, payload)
      }
      return settleCashHandover(selectedHandover.id, payload)
    },
    onSuccess: () => {
      onSuccess(
        isRegisterDeposit
          ? 'Đã ghi nhận nộp tiền vào ngân hàng thành công!'
          : 'Quyết toán biên bản nộp tiền thành công!',
      )
      setIsSettleModalOpen(false)
      setSelectedHandover(null)
      setSettleBankRef('')
      setSettleEvidenceRef('')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-list'] })
      void queryClient.invalidateQueries({ queryKey: ['private', 'funds'] })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  const cancelHandoverMutation = useMutation({
    mutationFn: (id: string) => cancelCashHandover(id),
    onSuccess: () => {
      onSuccess('Đã hủy biên bản bàn giao thành công!')
      void queryClient.invalidateQueries({ queryKey: ['private', employeeId, 'cash-handovers'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
      void queryClient.invalidateQueries({ queryKey: ['management-exceptions-list'] })
    },
    onError: (err) => {
      onError(errorMessage(err))
    },
  })

  const metrics = [
    { label: 'Biên bản chờ duyệt', value: handoverKpi.pendingCount, icon: Clock3, tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' },
    { label: 'Nộp ngân hàng quá hạn', value: handoverKpi.overdueCount, icon: AlertTriangle, tone: 'bg-destructive/10 text-destructive' },
    { label: 'Chờ nộp / quyết toán', value: handoverKpi.needDepositCount, icon: CreditCard, tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
    { label: 'Đã hoàn tất quyết toán', value: handoverKpi.settledCount, icon: ClipboardCheck, tone: 'bg-primary/10 text-primary dark:text-emerald-300' },
  ]
  const filtered = handoverViewMode === 'OVERDUE' || handoverStatusFilter !== 'ALL'

  return (
    <div className="min-w-0 space-y-5">
      <section aria-labelledby="handover-overview" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="handover-overview" className="text-base font-semibold">Tổng quan bàn giao</h2>
          <p className="text-xs text-muted-foreground">{t('cash.pageOnly')}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metrics.map(({ label, value, icon: Icon, tone }) => (
            <div key={label} className={cn(
              'min-w-0 rounded-xl border border-border bg-card p-3 shadow-xs sm:p-4',
              Icon === AlertTriangle && value > 0 && handoversQuery.isSuccess && 'border-destructive/30',
            )}>
              <dt className="flex min-h-9 items-center gap-2 text-xs font-medium leading-snug text-muted-foreground sm:text-sm">
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', value > 0 && handoversQuery.isSuccess ? tone : 'bg-muted text-muted-foreground')}>
                  <Icon size={17} aria-hidden="true" />
                </span>
                {label}
              </dt>
              <dd className="mt-2 text-2xl font-bold leading-none tabular-nums">
                {handoversQuery.isSuccess ? value : '—'}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <Card className="min-w-0 overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="handover-list" className="text-lg font-semibold">Danh sách biên bản</h2>
            {handoversQuery.isSuccess && (
              <span className="text-sm tabular-nums text-muted-foreground">{handoversQuery.data.totalItems} biên bản</span>
            )}
          </div>
          <Button variant="outline" size="sm" className="min-h-10" disabled={handoversQuery.isFetching} onClick={() => void handoversQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" className={cn(handoversQuery.isFetching && 'motion-safe:animate-spin')} />
            {t('common.refresh')}
          </Button>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-y border-border bg-muted/25 px-4 py-3 sm:px-5">
          <div role="group" aria-label="Phạm vi biên bản" className="flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-1">
            {canReadHandovers && <button
              type="button"
            onClick={() => { setHandoverViewMode('ALL'); setPage(1) }}
              aria-pressed={handoverViewMode === 'ALL'}
              className={cn(
                'min-h-10 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                handoverViewMode === 'ALL'
                  ? 'bg-card text-primary shadow-xs dark:text-emerald-300'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Tất cả biên bản
            </button>}
            {canCreateHandover && <button
              type="button"
            onClick={() => { setHandoverViewMode('MINE'); setPage(1) }}
              aria-pressed={handoverViewMode === 'MINE'}
              className={cn(
                'min-h-10 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                handoverViewMode === 'MINE'
                  ? 'bg-card text-primary shadow-xs dark:text-emerald-300'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Của tôi
            </button>}
            {canReadHandovers && <button
              type="button"
            onClick={() => { setHandoverViewMode('OVERDUE'); setPage(1) }}
              aria-pressed={handoverViewMode === 'OVERDUE'}
              className={cn(
                'min-h-10 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                handoverViewMode === 'OVERDUE'
                  ? 'bg-card font-semibold text-destructive shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Quá hạn SLA
            </button>}
          </div>

          {handoverViewMode !== 'OVERDUE' && (
            <label className="flex w-full flex-col gap-1.5 text-sm font-medium sm:w-auto">
              <span className="flex items-center gap-1.5"><ListFilter size={15} aria-hidden="true" />{t('cash.handoverStatus')}</span>
              <select
                value={handoverStatusFilter}
                onChange={(e) => { setHandoverStatusFilter(e.target.value as CashHandoverStatus | 'ALL'); setPage(1) }}
                className="min-h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-sm sm:min-w-48"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="PENDING">Chờ duyệt</option>
                <option value="APPROVED">Đã duyệt</option>
                <option value="REJECTED">Đã từ chối</option>
                <option value="CANCELLED">Đã hủy</option>
              </select>
            </label>
          )}
        </div>

        {handoversQuery.isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-destructive">
            <p className="flex min-w-0 items-start gap-2"><AlertTriangle size={17} className="shrink-0" aria-hidden="true" />{errorMessage(handoversQuery.error)}</p>
            <Button variant="outline" disabled={handoversQuery.isFetching} onClick={() => void handoversQuery.refetch()}>{t('common.retry')}</Button>
          </div>
        ) : handoversQuery.isLoading ? (
          <p role="status" className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground">
            <RefreshCw size={17} className="motion-safe:animate-spin" aria-hidden="true" />
            {t('common.loading')}
          </p>
        ) : handoversList.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:py-14">
            <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><FileText size={23} aria-hidden="true" /></span>
            <div className="space-y-1">
              <p className="font-semibold">{filtered ? 'Không có biên bản phù hợp' : 'Chưa có biên bản bàn giao'}</p>
              <p className="text-sm text-muted-foreground">{filtered ? 'Thay đổi bộ lọc để xem các biên bản khác.' : 'Biên bản được lập sau khi đóng ca thu ngân.'}</p>
            </div>
            {filtered ? (
              <Button variant="outline" onClick={() => { setHandoverViewMode(canReadHandovers ? 'ALL' : 'MINE'); setHandoverStatusFilter('ALL'); setPage(1) }}>
                Bỏ bộ lọc
              </Button>
            ) : canCreateHandover && canReadFunds && page === 1 ? (
              <Button variant="outline" onClick={() => { setCreateHandoverShiftId(''); setIsCreateModalOpen(true) }}>
                <Plus size={16} aria-hidden="true" />Tạo biên bản
              </Button>
            ) : null}
          </div>
        ) : (
          <div role="region" aria-labelledby="handover-list" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
            <table className="w-full min-w-[60rem] text-left text-sm">
              <thead className="border-b border-border bg-muted/45 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Mã biên bản</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Thu ngân</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Quỹ nguồn → Quỹ đích</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-right">Tiền nộp chuyển</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-right">Tiền giữ lại</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-right">Lệch két</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-center">Trạng thái</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-center">Quyết toán</th>
                  <th scope="col" className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {handoversList.map((h) => {
                  const isPending = h.status === 'PENDING'
                  const isApproved = h.status === 'APPROVED'
                  const isRequester = h.requestedById === employeeId
                  const isOverdue =
                    isApproved &&
                    h.settlementStatus === 'PENDING' &&
                    h.settlementDueAt &&
                    new Date(h.settlementDueAt).getTime() < nowTimestamp

                  return (
                    <tr key={h.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-foreground">
                        {h.id.slice(0, 8)}...
                        <span className="text-[10px] text-muted-foreground block font-sans">
                          {formatDate(h.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {h.requestedBy?.fullName || 'Thu ngân'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <span className="font-medium text-foreground">{h.sourceFund?.name}</span>
                        <ArrowRight className="w-3 h-3 inline mx-1 text-muted-foreground" />
                        <span className="font-medium text-foreground">{h.destinationFund?.name}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                        {formatPrice(h.transferAmount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {formatPrice(h.retainedCash)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {Number(h.varianceAmount) === 0 ? (
                          <span className="text-muted-foreground">0 đ</span>
                        ) : Number(h.varianceAmount) < 0 ? (
                          <span className="text-rose-600 font-semibold">{formatPrice(h.varianceAmount)}</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">+{formatPrice(h.varianceAmount)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant={
                            isPending
                              ? 'warning'
                              : isApproved
                                ? 'success'
                                : h.status === 'REJECTED'
                                  ? 'destructive'
                                  : 'outline'
                          }
                        >
                          {isPending
                            ? 'Chờ duyệt'
                            : isApproved
                              ? 'Đã duyệt'
                              : h.status === 'REJECTED'
                                ? 'Từ chối'
                                : 'Đã hủy'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {h.settlementStatus !== 'NOT_REQUIRED' ? (
                          <Badge
                            variant={
                              h.settlementStatus === 'SETTLED'
                                ? 'success'
                                : isOverdue
                                  ? 'destructive'
                                  : 'warning'
                            }
                          >
                            {h.settlementStatus === 'SETTLED'
                              ? 'Đã khớp sao kê'
                              : isOverdue
                                ? 'Quá hạn nộp'
                                : 'Chờ nộp NH'}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">{t('cash.notRequired')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedHandover(h)
                              setIsDetailModalOpen(true)
                            }}
                            className="min-h-9 px-2"
                            title="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>

                          {/* Quản lý duyệt/từ chối */}
                          {canReviewHandover && isPending && !isRequester && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedHandover(h)
                                  setIsApproveModalOpen(true)
                                }}
                                className="min-h-9 px-2 text-emerald-600 hover:text-emerald-700"
                                title="Duyệt bàn giao"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedHandover(h)
                                  setIsRejectModalOpen(true)
                                }}
                                className="min-h-9 px-2 text-rose-600 hover:text-rose-700"
                                title="Từ chối"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}

                          {/* Thu ngân hoặc Quản lý nộp ngân hàng */}
                          {isApproved &&
                            h.settlementStatus === 'PENDING' &&
                            h.destinationFund?.type === 'BANK' &&
                            (canSettleHandover || canCreateHandover) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedHandover(h)
                                  setIsRegisterDeposit(canCreateHandover && !canSettleHandover)
                                  setIsSettleModalOpen(true)
                                }}
                                className="min-h-9 px-2 text-blue-600 dark:text-blue-400 gap-1 text-[11px]"
                              >
                                <CreditCard className="w-3 h-3" />
                                Nộp tiền
                              </Button>
                            )}

                          {/* Hủy nếu là người tạo và còn pending */}
                          {isPending && isRequester && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => cancelHandoverMutation.mutate(h.id)}
                              className="min-h-9 px-2 text-rose-500 hover:text-rose-600 text-[11px]"
                            >
                              Hủy
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {handoversQuery.isSuccess && (page > 1 || handoversQuery.data.totalPages > 1) && (
          <div className="border-t border-border px-4 py-3 sm:px-5">
            <Pagination page={page} totalPages={Math.max(1, handoversQuery.data.totalPages)} onPage={setPage} disabled={handoversQuery.isFetching} />
          </div>
        )}
      </Card>

      {/* ========================================================================= */}
      {/* HANDOVER MODALS */}
      {/* ========================================================================= */}

      {/* 1. CREATE HANDOVER MODAL */}
      <Dialog
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      >
        <DialogHeader>
          <DialogTitle>Lập biên bản Bàn giao Két tiền mặt</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!createHandoverShiftId || !createHandoverDestFundId) {
              onError('Vui lòng chọn ca làm việc và quỹ tiếp nhận')
              return
            }
            createHandoverMutation.mutate()
          }}
          className="flex flex-col gap-4 mt-2"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-shift" className="text-sm font-medium">{t('cash.closedShifts')}</label>
            <select
              id="handover-shift"
              value={createHandoverShiftId}
              onChange={(e) => { setCreateHandoverShiftId(e.target.value); setCreateHandoverDestFundId('') }}
              disabled={closedShiftsQuery.isPending || closedShiftsQuery.isError}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              required
            >
              <option value="">{t('cash.selectClosedShift')}</option>
              {closedShiftsQuery.data?.list.map(shift => <option key={shift.id} value={shift.id}>
                {formatDateTime(shift.closedAt ?? shift.openedAt, { seconds: true })}
              </option>)}
            </select>
            {selectedClosedShift && <p className="break-words text-sm text-foreground">{selectedClosedShift.fund?.name} · {formatPrice(selectedClosedShift.reportedEndingCash ?? '0')}</p>}
            {closedShiftsQuery.isError && <p role="alert">{errorMessage(closedShiftsQuery.error)} <Button type="button" variant="outline" onClick={() => void closedShiftsQuery.refetch()}>{t('common.retry')}</Button></p>}
            {closedShiftsQuery.isSuccess && !closedShiftsQuery.data.list.length && <p role="status">{t('cash.noClosedShifts')}</p>}
            {closedShiftsQuery.data && closedShiftsQuery.data.totalPages > 1 && <Pagination page={closedShiftPage} totalPages={closedShiftsQuery.data.totalPages} disabled={closedShiftsQuery.isFetching} onPage={next => { setClosedShiftPage(next); setCreateHandoverShiftId('') }} />}
            <span className="text-xs text-muted-foreground">
              {t('cash.closedShiftHint')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-fund" className="text-sm font-medium">Quỹ tiếp nhận bàn giao *</label>
            <select
              id="handover-fund"
              disabled={!canReadFunds || fundsQuery.isPending || fundsQuery.isError}
              value={createHandoverDestFundId}
              onChange={(e) => setCreateHandoverDestFundId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
              required
            >
              <option value="">-- Chọn quỹ đích (Két an toàn / Ngân hàng) --</option>
              {fundsList.filter(f => f.id !== selectedClosedShift?.fundId).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.type === 'CASH' ? 'Két an toàn/Quầy' : 'Tài khoản Ngân hàng'})
                </option>
              ))}
            </select>
            {!canReadFunds && <p role="alert">{t('cash.fundsPermissionRequired')}</p>}
            {fundsQuery.isError && <p role="alert">{errorMessage(fundsQuery.error)} <Button type="button" variant="outline" onClick={() => void fundsQuery.refetch()}>{t('common.retry')}</Button></p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-retained-cash" className="text-sm font-medium">Số tiền giữ lại trong ngăn kéo (VND) *</label>
            <Input
              id="handover-retained-cash"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={createHandoverRetained}
              onChange={(e) => setCreateHandoverRetained(e.target.value)}
              placeholder="Ví dụ: 500000"
              required
            />
            <span className="text-xs text-muted-foreground">
              Tiền nộp chuyển = Tiền kiểm đếm - Tiền giữ lại
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-note" className="text-sm font-medium">Ghi chú bàn giao</label>
            <Textarea
              id="handover-note"
              value={createHandoverNote}
              onChange={(e) => setCreateHandoverNote(e.target.value)}
              placeholder="Ghi chú người nhận, niêm phong túi tiền..."
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Hủy bỏ
            </Button>
            <Button
              type="submit"
              variant="default"
              disabled={createHandoverMutation.isPending || !canReadFunds || fundsQuery.isPending || fundsQuery.isError || closedShiftsQuery.isPending || closedShiftsQuery.isError || !selectedClosedShift || !createHandoverDestFundId}
            >
              {createHandoverMutation.isPending ? 'Đang tạo...' : 'Xác nhận gửi biên bản'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* 2. APPROVE HANDOVER MODAL */}
      <Dialog
        open={isApproveModalOpen}
        onClose={() => setIsApproveModalOpen(false)}
      >
        <DialogHeader>
          <DialogTitle>Xác nhận Phê duyệt Biên bản Bàn giao</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 mt-2">
          <p className="text-sm text-muted-foreground">
            Bạn đang phê duyệt biên bản bàn giao két{' '}
            <strong className="text-foreground">#{selectedHandover?.id.slice(0, 8)}</strong> với số tiền nộp chuyển{' '}
            <strong className="text-emerald-600">
              {formatPrice(selectedHandover?.transferAmount || '0')}
            </strong>
            .
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-approval-note" className="text-sm font-medium">Ghi chú phê duyệt (tùy chọn)</label>
            <Textarea
              id="handover-approval-note"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="Đã nhận đủ túi tiền niêm phong..."
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsApproveModalOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="default"
              onClick={() => approveHandoverMutation.mutate()}
              disabled={approveHandoverMutation.isPending}
            >
              {approveHandoverMutation.isPending ? 'Đang duyệt...' : 'Phê duyệt bàn giao'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 3. REJECT HANDOVER MODAL */}
      <Dialog
        open={isRejectModalOpen}
        onClose={() => setIsRejectModalOpen(false)}
      >
        <DialogHeader>
          <DialogTitle>Từ chối Biên bản Bàn giao Két</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 mt-2">
          <p className="text-sm text-muted-foreground">
            Vui lòng nhập lý do từ chối để thu ngân kiểm đếm lại hoặc điều chỉnh số tiền:
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-rejection-note" className="text-sm font-medium">Lý do từ chối *</label>
            <Textarea
              id="handover-rejection-note"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Tiền thực tế thiếu 50,000 đ so với phiếu bàn giao..."
              rows={3}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsRejectModalOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!rejectReason.trim()) {
                  onError('Vui lòng nhập lý do từ chối')
                  return
                }
                rejectHandoverMutation.mutate()
              }}
              disabled={rejectHandoverMutation.isPending}
            >
              {rejectHandoverMutation.isPending ? 'Đang từ chối...' : 'Xác nhận từ chối'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 4. SETTLE / REGISTER DEPOSIT MODAL */}
      <Dialog
        open={isSettleModalOpen}
        onClose={() => setIsSettleModalOpen(false)}
      >
        <DialogHeader>
          <DialogTitle>
            {isRegisterDeposit ? 'Ghi nhận Nộp tiền vào Ngân hàng' : 'Quyết toán Biên bản Nộp tiền'}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 mt-2">
          <p className="text-sm text-muted-foreground">
            Số tiền nộp chuyển:{' '}
            <strong className="text-emerald-600">
              {formatPrice(selectedHandover?.transferAmount || '0')}
            </strong>{' '}
            vào quỹ <strong className="text-foreground">{selectedHandover?.destinationFund?.name}</strong>.
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-bank-reference" className="text-sm font-medium">Mã giao dịch / Mã tham chiếu Ngân hàng *</label>
            <Input
              id="handover-bank-reference"
              value={settleBankRef}
              onChange={(e) => setSettleBankRef(e.target.value)}
              placeholder="Ví dụ: VCB-20261002-889922"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="handover-evidence-reference" className="text-sm font-medium">Chứng từ / Giấy nộp tiền tham chiếu *</label>
            <Input
              id="handover-evidence-reference"
              value={settleEvidenceRef}
              onChange={(e) => setSettleEvidenceRef(e.target.value)}
              placeholder="Ví dụ: Biên lai nộp tiền quầy giao dịch số 0928..."
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsSettleModalOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="default"
              onClick={() => {
                if (!settleBankRef.trim() || !settleEvidenceRef.trim()) {
                  onError('Vui lòng nhập đầy đủ mã ngân hàng và chứng từ nộp tiền')
                  return
                }
                settleHandoverMutation.mutate()
              }}
              disabled={settleHandoverMutation.isPending}
            >
              {settleHandoverMutation.isPending ? 'Đang lưu...' : 'Xác nhận nộp tiền'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 5. HANDOVER DETAILS MODAL */}
      <Dialog
        open={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
      >
        <DialogHeader>
          <DialogTitle>Chi tiết Biên bản #{selectedHandover?.id.slice(0, 8)}</DialogTitle>
        </DialogHeader>
        {selectedHandover && (
          <div className="flex flex-col gap-4 text-xs mt-2">
            <div className="grid grid-cols-2 gap-3 p-3 bg-muted/40 rounded-xl">
              <div>
                <span className="text-muted-foreground block">Thu ngân lập phiếu:</span>
                <span className="font-semibold text-foreground">{selectedHandover.requestedBy?.fullName}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Thời gian tạo:</span>
                <span className="font-medium text-foreground">
                  {formatDateTime(selectedHandover.createdAt, { seconds: true })}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Quỹ nguồn:</span>
                <span className="font-medium text-foreground">{selectedHandover.sourceFund?.name}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Quỹ đích:</span>
                <span className="font-medium text-foreground">{selectedHandover.destinationFund?.name}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-y border-border py-3">
              <div>
                <span className="text-muted-foreground block">Tiền thực kiểm:</span>
                <span className="font-bold text-foreground">{formatPrice(selectedHandover.countedCash)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Tiền bàn giao nộp:</span>
                <span className="font-bold text-emerald-600">{formatPrice(selectedHandover.transferAmount)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Tiền giữ lại két:</span>
                <span className="font-medium text-foreground">{formatPrice(selectedHandover.retainedCash)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Chênh lệch két:</span>
                <span className="font-medium">{formatPrice(selectedHandover.varianceAmount)}</span>
              </div>
            </div>

            {selectedHandover.note && (
              <div>
                <span className="text-muted-foreground block">Ghi chú của thu ngân:</span>
                <p className="mt-0.5 text-foreground italic">{selectedHandover.note}</p>
              </div>
            )}

            {selectedHandover.resolvedBy && (
              <div className="p-3 bg-emerald-500/5 rounded-xl border border-emerald-500/10">
                <span className="text-muted-foreground block">Phê duyệt bởi:</span>
                <p className="font-semibold text-foreground">
                  {selectedHandover.resolvedBy.fullName}
                  {selectedHandover.resolvedAt && (
                    <span className="font-normal text-muted-foreground ml-2">
                      ({formatDateTime(selectedHandover.resolvedAt, { seconds: true })})
                    </span>
                  )}
                </p>
                {selectedHandover.resolutionNote && (
                  <p className="text-muted-foreground mt-1">Ghi chú: {selectedHandover.resolutionNote}</p>
                )}
              </div>
            )}

            {selectedHandover.bankReference && (
              <div className="p-3 bg-blue-500/5 rounded-xl border border-blue-500/10">
                <span className="text-muted-foreground block">Giao dịch nộp ngân hàng:</span>
                <p className="font-mono text-foreground font-medium mt-0.5">
                  Ref: {selectedHandover.bankReference}
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Chứng từ: {selectedHandover.evidenceReference}
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => setIsDetailModalOpen(false)}>
                Đóng
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
