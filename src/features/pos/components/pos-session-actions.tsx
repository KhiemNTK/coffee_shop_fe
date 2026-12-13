import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { CheckCircle2, GitMerge, Split } from 'lucide-react'
import type { Session } from '../../auth/session'
import { getDiningTables, splitSession, type SessionDetail } from '../pos.api'
import { mergeTables } from '../../dining-tables/dining-tables.api'
import { posKeys } from '../pos.keys'
import { kitchenKeys } from '../../kitchen/kitchen.api'
import { errorMessage } from '@/shared/api/client'
import { Button, Dialog, Input } from '@/shared/ui'
import { WorkflowPermissions } from '@/shared/auth/workflow-permissions'

export function PosSessionActions({
  session,
  disabled,
}: {
  session: SessionDetail
  disabled: boolean
}) {
  const { t: translate } = useTranslation()
  const { access } = useOutletContext<Session>()
  const [mode, setMode] = useState<'merge' | 'split' | null>(null)
  if (!session.table || session.sessionStatus !== 'ACTIVE') return null
  return (
    <>
      {access.hasAll(...WorkflowPermissions.mergeTables) && (
        <Button variant="outline" disabled={disabled} onClick={() => setMode('merge')}>
          <GitMerge className="h-4 w-4" />
          {translate('pos.merge')}
        </Button>
      )}
      {access.hasAll(...WorkflowPermissions.splitTable) && (
        <Button variant="outline" disabled={disabled} onClick={() => setMode('split')}>
          <Split className="h-4 w-4" />
          {translate('pos.split')}
        </Button>
      )}
      {mode && <SessionActionDialog mode={mode} session={session} onClose={() => setMode(null)} />}
    </>
  )
}

function SessionActionDialog({
  mode,
  session,
  onClose,
}: {
  mode: 'merge' | 'split'
  session: SessionDetail
  onClose: () => void
}) {
  const { t: translate } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const allowed = access.hasAll(...WorkflowPermissions[mode === 'merge' ? 'mergeTables' : 'splitTable'])
  const navigate = useNavigate()
  const client = useQueryClient()
  // Freeze original quantities while the parent continues polling.
  const [snapshot] = useState(() =>
    session.orderItems.filter(
      (item) => !item.isPaid && !item.invoiceId && item.serveStatus !== 'CANCELLED'
    )
  )
  const [target, setTarget] = useState('')
  const [destinationSessionId, setDestinationSessionId] = useState<string | null>(null)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [review, setReview] = useState(false)
  const flight = useRef(false)
  const tables = useQuery({
    queryKey: posKeys.tables(employee.id),
    queryFn: ({ signal }) => getDiningTables(signal),
    enabled: allowed,
    refetchInterval: 10_000,
  })
  const choices =
    tables.data?.filter(
      (table) =>
        table.id !== session.table?.id &&
        (mode === 'merge'
          ? table.status === 'OCCUPIED' && table.orderSessions.length > 0
          : table.status === 'EMPTY')
    ) ?? []
  const items = snapshot
    .filter((item) => Number(quantities[item.id] || 0) > 0)
    .map((item) => ({
      orderItemId: item.id,
      expectedOriginalQuantity: item.quantity,
      quantityToMove: Number(quantities[item.id]),
    }))
  const invalid = snapshot.some((item) => {
    const value = Number(quantities[item.id] || 0)
    return (
      !Number.isInteger(value) ||
      value < 0 ||
      value > item.quantity ||
      (value > 0 && value < item.quantity && item.serveStatus !== 'PENDING')
    )
  })
  const targetBlocked = mode === 'merge' &&
    choices.find((table) => table.id === target)?.orderSessions[0]?.mergeBlocked === true
  const sourceBlocked = mode === 'merge' && session.orderItems.some((item) => item.isPaid || item.invoiceId)
  const eligible =
    !allowed ? false : mode === 'split'
      ? items.length > 0 && !invalid
      : !sourceBlocked && !targetBlocked && Boolean(destinationSessionId)
  const mutation = useMutation({
    mutationFn: () => {
      if (mode === 'merge') {
        if (!destinationSessionId) throw new Error(translate('pos.chooseValidTable'))
        return mergeTables([session.table!.id], target, [session.id], destinationSessionId)
      }
      return splitSession({
        sourceOrderSessionId: session.id,
        destinationTableId: target,
        itemsToMove: items,
      })
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: posKeys.tables(employee.id) })
      void client.invalidateQueries({ queryKey: ['private', employee.id, 'orders'] })
      void client.invalidateQueries({ queryKey: kitchenKeys.all(employee.id) })
      onClose()
      navigate('/staff/pos')
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: ['private', employee.id, 'orders'] })
      void tables.refetch()
    },
    onSettled: () => {
      flight.current = false
    },
  })
  return (
    <Dialog
      open
      maxWidth="lg"
      onClose={() => {
        if (!mutation.isPending) onClose()
      }}
    >
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (flight.current || mutation.isPending || mutation.isError || !target || !eligible)
            return
          if (review) {
            flight.current = true
            mutation.mutate()
          } else setReview(true)
        }}
      >
        <h2 className="pr-8 text-lg font-semibold">
          {mode === 'merge' ? translate('pos.merge') : translate('pos.split')} ·{' '}
          {session.table?.name}
        </h2>
        <fieldset disabled={mutation.isPending || review} className="space-y-4">
          <label className="block">
            {translate('pos.destination')}
            <select
              required
              className="mt-1 block w-full rounded border p-2"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setDestinationSessionId(
                  tables.data?.find((table) => table.id === e.target.value)?.orderSessions[0]?.id ??
                    null
                )
              }}
            >
              <option value="">{translate('pos.chooseTable')}</option>
              {choices.map((table) => {
                const blocked = mode === 'merge' && table.orderSessions[0]?.mergeBlocked
                return (
                  <option key={table.id} value={table.id} disabled={blocked}>
                    {blocked ? translate('pos.mergeBlockedTable', { table: table.name }) : table.name}
                  </option>
                )
              })}
            </select>
          </label>
          {tables.isError && <p role="alert">{errorMessage(tables.error)}</p>}
          {mode === 'split' &&
            snapshot.map((item) => (
              <label
                key={item.id}
                className="flex items-center justify-between gap-3 border-b py-2"
              >
                <span className="min-w-0 break-words">
                  {item.menuItem.name} {translate('pos.currentItemsPrefix')} {item.quantity}
                  {item.serveStatus !== 'PENDING' && translate('pos.wholeLinesOnly')}
                </span>
                <Input
                  className="w-24 shrink-0"
                  aria-label={translate('pos.splitQuantity') + ' ' + item.menuItem.name}
                  type="number"
                  min={0}
                  max={item.quantity}
                  step={item.serveStatus === 'PENDING' ? 1 : item.quantity}
                  value={quantities[item.id] ?? '0'}
                  onChange={(e) => setQuantities({ ...quantities, [item.id]: e.target.value })}
                />
              </label>
            ))}
        </fieldset>
        {(sourceBlocked || targetBlocked) && <p role="alert">{translate('pos.noInvoicedMerge')}</p>}
        {review && (
          <p>
            {translate('pos.confirmTransfer')}{' '}
            {mode === 'merge'
              ? translate('pos.allItems')
              : items.reduce((sum, item) => sum + item.quantityToMove, 0) +
                translate('common.servings')}{' '}
            sang {choices.find((table) => table.id === target)?.name}?
          </p>
        )}
        {mutation.isError && (
          <p role="alert" className="text-destructive">
            {errorMessage(mutation.error)} {translate('pos.reviewSessions')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={!target || !eligible || mutation.isPending || mutation.isError}
          >
            <CheckCircle2 className="h-4 w-4" />
            {review ? translate('common.confirm') : translate('pos.reviewTransfer')}
          </Button>
          {review && !mutation.isPending && (
            <Button type="button" variant="outline" onClick={() => setReview(false)}>
              {translate('common.back')}
            </Button>
          )}
          {mutation.isError && (
            <Button type="button" variant="outline" onClick={onClose}>
              {translate('pos.closeToReview')}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
