import { useTranslation } from 'react-i18next'
import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { AlertCircle, CheckCircle2, Clock, Package, RefreshCw, ShoppingBag, Utensils } from 'lucide-react'
import type { Session } from '../auth/session'
import {
  getPendingOnlineOrders,
  getFulfillmentOnlineOrders,
  acceptOnlineOrder,
  rejectOnlineOrder,
  cancelAcceptedOnlineOrder,
  markOnlineOrderNoShow,
  onlineOrderKeys,
  type FulfillmentOrder,
} from './online-orders.api'
import { kitchenKeys } from '../kitchen/kitchen.api'
import { errorMessage } from '../../shared/api/client'
import { Button, OperationsSummary, Tabs, TabsList, TabsTrigger } from '../../shared/ui'
import { Pagination } from '../../shared/ui/pagination'
import { StaffPendingOrdersTab } from './components/staff-pending-orders-tab'
import { PickupCollectionPanel } from '@/features/online-orders/pickup-panels'
import { StaffFulfillmentOrdersTab } from './components/staff-fulfillment-orders-tab'
import { CollectOrderModal, OrderReviewDialog } from './components/staff-order-modals'
import { IntakeControl } from './components/intake-control'
import { WorkflowPermissions } from '@/shared/auth/workflow-permissions'

type ReviewAction =
  | { kind: 'accept' | 'no-show'; id: string }
  | { kind: 'reject' | 'cancel'; id: string; reason: string }
type ReviewTarget = { kind: 'reject' | 'cancel' | 'no-show'; id: string; name: string }

export default function StaffOnlineOrdersPage() {
  const { t: translate } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const client = useQueryClient()

  const canRead = access.has('/online-orders_read')
  const canReview = access.has('/online-orders_review')
  const canCollect = access.hasAll(...WorkflowPermissions.collectOnlineOrder)
  const canManageIntake = access.has('/online-orders_manage-intake')
  const canHandoffByCode = access.has('/orders_items_handoff')
  const [params, setParams] = useSearchParams()
  const activeTab = params.get('tab') === 'fulfillment' ? 'fulfillment' : 'pending'
  const overdueOnly = params.get('overdueOnly') === 'true'
  const [displayOverdueOnly, setDisplayOverdueOnly] = useOptimistic(overdueOnly)
  const page =
    z.coerce
      .number()
      .int()
      .min(1)
      .max(100_000)
      .safeParse(params.get('page') ?? 1).data ?? 1
  function setFilters(changes: Record<string, string | null>) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key)
        else next.set(key, value)
      }
      return next
    })
  }
  const setPage = (value: number) => setFilters({ page: value === 1 ? null : String(value) })
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [target, setTarget] = useState<ReviewTarget | null>(null)
  const [collecting, setCollecting] = useState<FulfillmentOrder | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reviewRequired, setReviewRequired] = useState(false)
  const flight = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const pending = useQuery({
    queryKey: [...onlineOrderKeys.all(employee.id), 'pending', page],
    queryFn: ({ signal }) => getPendingOnlineOrders({ page, itemPerPage: 20 }, signal),
    enabled: canRead && activeTab === 'pending',
    refetchInterval: 10_000,
  })
  const fulfillment = useQuery({
    queryKey: [...onlineOrderKeys.all(employee.id), 'fulfillment', page, overdueOnly],
    queryFn: ({ signal }) =>
      getFulfillmentOnlineOrders({ page, itemPerPage: 20, overdueOnly }, signal),
    enabled: canRead && activeTab === 'fulfillment',
    refetchInterval: 10_000,
  })
  const current = activeTab === 'pending' ? pending : fulfillment
  function invalidate() {
    void client.invalidateQueries({ queryKey: ['management-exceptions-summary'] })
    void client.invalidateQueries({ queryKey: ['management-exceptions-list'] })
    for (const key of [
      onlineOrderKeys.all(employee.id),
      kitchenKeys.all(employee.id),
      ['private', employee.id, 'orders'],
      ['private', employee.id, 'invoices'],
      ['private', employee.id, 'cashier-shift'],
      ['private', employee.id, 'inventory-waste'],
      ['private', 'funds'],
    ])
      void client.invalidateQueries({ queryKey: key })
  }
  const mutation = useMutation({
    retry: false,
    mutationFn: async (action: ReviewAction) => {
      switch (action.kind) {
        case 'accept':
          await acceptOnlineOrder(action.id)
          break
        case 'reject':
          await rejectOnlineOrder(action.id, action.reason)
          break
        case 'cancel':
          await cancelAcceptedOnlineOrder(action.id, action.reason)
          break
        case 'no-show':
          await markOnlineOrderNoShow(action.id)
          break
      }
    },
    onSuccess: (_, action) => {
      setTarget(null)
      setActionError(null)
      setNotice(
        {
          accept: translate('takeaway.acceptedNotice'),
          reject: translate('takeaway.rejectedNotice'),
          cancel: translate('takeaway.cancelledNotice'),
          'no-show': translate('takeaway.noShowNotice'),
        }[action.kind],
      )
    },
    onError: (error) => {
      setReviewRequired(true)
      setActionError(errorMessage(error))
    },
    onSettled: () => {
      flight.current = false
      invalidate()
    },
  })
  const blocked = mutation.isPending || reviewRequired || current.isFetching || !current.isSuccess
  function submit(action: ReviewAction) {
    if (!canReview || flight.current || blocked) return
    flight.current = true
    setActionError(null)
    setNotice(null)
    mutation.mutate(action)
  }
  async function refresh() {
    if (flight.current) return
    const result = await current.refetch()
    if (result.isSuccess) {
      setReviewRequired(false)
      setActionError(null)
      setTarget(null)
    }
  }
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
            <ShoppingBag size={22} aria-hidden="true" />
          </span>
          <h1 className="min-w-0 text-xl font-bold tracking-tight sm:text-2xl">{translate('takeaway.staffHeading')}</h1>
        </div>
        <Button
          variant="outline"
          className="min-h-11"
          disabled={current.isFetching || mutation.isPending}
          onClick={() => void refresh()}
        >
          <RefreshCw size={16} aria-hidden="true" className={current.isFetching ? 'motion-safe:animate-spin' : undefined} />
          {translate('common.refresh')}
        </Button>
      </header>
      {(canManageIntake || canHandoffByCode) && (
        <div className={canManageIntake && canHandoffByCode
          ? 'grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
          : 'min-w-0'}>
          {canManageIntake && <IntakeControl employeeId={employee.id} />}
          {canHandoffByCode && <PickupCollectionPanel />}
        </div>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}
      {actionError && !target && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertCircle size={18} aria-hidden="true" />
          <p>{actionError}</p>
          {reviewRequired && (
            <Button
              variant="outline"
              size="sm"
              disabled={current.isFetching}
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {translate('takeaway.reviewList')}
            </Button>
          )}
        </div>
      )}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (!flight.current)
            setFilters({ tab: value === 'fulfillment' ? value : null, page: null })
        }}
      >
        <TabsList className="grid h-auto w-full grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] gap-1 rounded-xl border border-border p-1 sm:inline-grid sm:w-auto sm:grid-cols-[auto_auto]">
          <TabsTrigger value="pending" className="min-h-11 whitespace-normal px-3">{translate('takeaway.pending')}</TabsTrigger>
          <TabsTrigger value="fulfillment" className="min-h-11 whitespace-normal px-3">{translate('takeaway.fulfillmentTab')}</TabsTrigger>
        </TabsList>
      </Tabs>
      {activeTab === 'pending' && pending.isSuccess && <OperationsSummary variant="cards" className="grid-cols-2" label={translate('takeaway.pending')} metrics={[
        { label: translate('ops.queue.count'), value: pending.data.totalItems, icon: Package },
        { label: translate('ops.queue.expiringCount'), value: pending.data.list.filter(order => {
          const remaining = Date.parse(order.expiresAt) - nowMs
          return remaining > 0 && remaining <= 5 * 60_000
        }).length, icon: AlertCircle, tone: 'warning', note: translate('ops.queue.pageScope') },
        { label: translate('ops.queue.scheduledCount'), value: pending.data.list.filter(order => order.pickupAt).length, icon: Clock, note: translate('ops.queue.pageScope') },
        { label: translate('ops.queue.linesCount'), value: pending.data.list.reduce((count, order) => count + order.items.length, 0), icon: Utensils, note: translate('ops.queue.pageScope') },
      ]} />}
      {activeTab === 'pending' ? (
        <>
          <StaffPendingOrdersTab
            orders={pending.data?.list ?? []}
            isLoading={pending.isPending}
            isError={pending.isError}
            error={pending.error}
            onRefetch={() => void refresh()}
            nowMs={nowMs}
            canReview={canReview}
            isBlocked={blocked}
            isAcceptPending={mutation.isPending}
            onAccept={(id) => submit({ kind: 'accept', id })}
            onReject={(order) => {
              if (!blocked) setTarget({ kind: 'reject', id: order.id, name: order.pickupName })
            }}
          />
        </>
      ) : (
        <StaffFulfillmentOrdersTab
          orders={fulfillment.data?.list ?? []}
          totalItems={fulfillment.data?.totalItems}
          isLoading={fulfillment.isPending}
          isError={fulfillment.isError}
          error={fulfillment.error}
          onRefetch={() => void refresh()}
          overdueOnly={displayOverdueOnly}
          setOverdueOnly={(value) => {
            startTransition(() => {
              setDisplayOverdueOnly(value)
              setFilters({ overdueOnly: value ? 'true' : null, page: null })
            })
          }}
          canReview={canReview}
          canCollect={canCollect && !blocked}
          onCollect={setCollecting}
          isNoShowPending={blocked}
          onNoShow={(id) => {
            const order = fulfillment.data?.list.find((value) => value.id === id)
            if (order && !blocked) setTarget({ kind: 'no-show', id, name: order.pickupName })
          }}
          onCancel={(order) => {
            if (!blocked) setTarget({ kind: 'cancel', id: order.id, name: order.pickupName })
          }}
        />
      )}
      {current.isSuccess && (
        <>
          {(current.data.totalPages > 1 || page > 1) && (
            <Pagination
              page={page}
              totalPages={current.data.totalPages}
              disabled={current.isFetching || mutation.isPending}
              onPage={setPage}
            />
          )}
          {page > Math.max(1, current.data.totalPages) && (
            <Button variant="outline" onClick={() => setPage(1)}>
              {translate('common.firstPage')}
            </Button>
          )}
        </>
      )}
      {canReview && target && (
        <OrderReviewDialog
          key={target.kind + target.id}
          kind={target.kind}
          name={target.name}
          isPending={mutation.isPending}
          blocked={blocked}
          error={actionError}
          onReview={() => void refresh()}
          onClose={() => {
            if (!flight.current) setTarget(null)
          }}
          onConfirm={(reason) =>
            submit(
              target.kind === 'no-show'
                ? { kind: 'no-show', id: target.id }
                : { kind: target.kind, id: target.id, reason },
            )
          }
        />
      )}
      {canCollect && collecting && (
        <CollectOrderModal
          key={collecting.id}
          order={collecting}
          onClose={() => setCollecting(null)}
          onSettled={invalidate}
          onSuccess={() => {
            setCollecting(null)
            setNotice(translate('takeaway.cashSuccess'))
            invalidate()
          }}
        />
      )}
    </div>
  )
}
