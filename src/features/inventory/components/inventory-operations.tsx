import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '@/shared/lib/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useOutletContext } from 'react-router-dom'
import { z } from 'zod'
import { ArrowUpRight, Check, ClipboardList, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import type { Session } from '../../auth/session'
import { AdminTable, Button, Input, cn } from '../../../shared/ui'
import { Pagination } from '../../../shared/ui/pagination'
import { ApiError, errorMessage } from '../../../shared/api/client'
import { pendingOperationPrefix } from '../../../shared/api/idempotency'
import { pendingIntentKey, readPendingIntent, writePendingIntent, isPendingIntentExpired, type PendingIntent } from '../../../shared/api/pending-intent'
import { getInventoryItems } from '../inventory.api'
import { formatQuantity } from '../quantity'
import { bulkMoveStock, bulkMovementSchema, getInventoryWaste, type BulkMovement } from '../operations.api'

export function InventoryWasteTab() {
  const { t } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const filterId = useId()
  const [page, setPage] = useState(1)
  const [input, setInput] = useState('')
  const [filter, setFilter] = useState('')
  const [invalid, setInvalid] = useState(false)
  const canReadSessions = access.has('/orders_sessions_read')
  const waste = useQuery({
    queryKey: ['private', employee.id, 'inventory-waste', page, filter],
    queryFn: ({ signal }) => getInventoryWaste(page, filter || undefined, signal),
  })

  return (
    <section aria-label="Hao hụt nguyên liệu" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:text-emerald-300">
            <ClipboardList size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Nhật ký hao hụt</h2>
            {waste.isSuccess && (
              <p className="mt-0.5 text-sm text-muted-foreground">{waste.data.totalItems} bản ghi</p>
            )}
          </div>
        </div>
        <Button variant="outline" size="sm" className="min-h-10" disabled={waste.isFetching} onClick={() => void waste.refetch()}>
          <RefreshCw size={16} aria-hidden="true" className={cn(waste.isFetching && 'motion-safe:animate-spin')} />
          {t('common.refresh')}
        </Button>
      </header>

      <form
        className="space-y-2 border-y border-border bg-muted/25 px-4 py-4 sm:px-5"
        onSubmit={event => {
          event.preventDefault()
          const value = input.trim()
          const valid = !value || z.uuid().safeParse(value).success
          setInvalid(!valid)
          if (!valid) return
          setFilter(value)
          setPage(1)
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 basis-full space-y-1.5 sm:max-w-xl sm:flex-1 sm:basis-60">
            <label htmlFor={filterId} className="block text-sm font-medium">Mã món trong đơn</label>
            <Input
              id={filterId}
              className="h-11 min-w-0"
              value={input}
              onChange={event => { setInput(event.target.value); setInvalid(false) }}
              placeholder="Nhập mã món trong đơn"
              aria-invalid={invalid}
              aria-describedby={invalid ? filterId + '-error' : undefined}
            />
          </div>
          <Button type="submit" className="min-h-11">
            <Search size={16} aria-hidden="true" />Lọc hao hụt
          </Button>
          {(input || filter) && (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => {
              setInput('')
              setFilter('')
              setInvalid(false)
              setPage(1)
            }}>
              Bỏ bộ lọc
            </Button>
          )}
        </div>
        {invalid && <p id={filterId + '-error'} role="alert" className="text-sm text-destructive">Mã món phải là UUID hợp lệ.</p>}
        {filter && filter !== input.trim() && <p className="break-all text-xs text-muted-foreground">Đang lọc theo mã {filter}</p>}
      </form>

      {waste.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-destructive">
          <p className="min-w-0 break-words">{errorMessage(waste.error)}</p>
          <Button variant="outline" disabled={waste.isFetching} onClick={() => void waste.refetch()}>Thử lại</Button>
        </div>
      ) : waste.isPending ? (
        <p role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted-foreground">
          <RefreshCw size={17} className="motion-safe:animate-spin" aria-hidden="true" />Đang tải hao hụt…
        </p>
      ) : waste.data.list.length ? (
        <div className="[&_.admin-table-scroll]:border-0 [&_.admin-table]:min-w-[46rem]">
          <AdminTable label="Danh sách hao hụt nguyên liệu">
            <thead>
              <tr>
                <th scope="col">Nguyên liệu</th>
                <th scope="col" className="text-right">Số lượng hao hụt</th>
                <th scope="col">Món trong đơn</th>
                <th scope="col">Lý do</th>
                <th scope="col">Người ghi nhận</th>
              </tr>
            </thead>
            <tbody>
              {waste.data.list.map(row => (
                <tr key={row.id}>
                  <td className="max-w-52 font-semibold">{row.snapshot.inventoryItemName}</td>
                  <td className="max-w-36 text-right tabular-nums">
                    <span className="font-semibold">{formatQuantity(row.quantity)}</span>{' '}
                    <span className="whitespace-normal text-xs text-muted-foreground">{row.snapshot.unitName}</span>
                  </td>
                  <td className="max-w-64">
                    {canReadSessions ? (
                      <Link className="inline-flex items-baseline gap-1.5 font-medium text-primary underline-offset-4 hover:underline dark:text-emerald-300"
                        to={'/staff/pos/sessions/' + row.snapshot.orderItem.orderSessionId}>
                        <span>{row.snapshot.orderItem.menuItem.name}</span>
                        <ArrowUpRight size={13} className="shrink-0" aria-hidden="true" />
                      </Link>
                    ) : (
                      <span className="font-medium">{row.snapshot.orderItem.menuItem.name}</span>
                    )}
                    <code className="mt-1 block break-all text-xs text-muted-foreground">{row.orderItemId}</code>
                  </td>
                  <td className="min-w-40 max-w-80 leading-relaxed">
                    {row.reason === 'Customer did not collect the prepared order.'
                      ? t('inventory.waste.customerNoShow')
                      : row.reason}
                  </td>
                  <td className="max-w-52">
                    <span className="font-medium">{row.employee.fullName}</span>
                    <time dateTime={row.createdAt} className="mt-1 block text-xs tabular-nums text-muted-foreground">
                      {formatDateTime(row.createdAt, { seconds: true })}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <span className="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground"><ClipboardList size={21} aria-hidden="true" /></span>
          <p className="font-semibold">{filter ? 'Không có hao hụt cho mã món này' : 'Chưa có bản ghi hao hụt'}</p>
        </div>
      )}

      {waste.isSuccess && (page > 1 || waste.data.totalPages > 1) && (
        <div className="border-t border-border px-4 py-3 sm:px-5">
          <Pagination page={page} totalPages={Math.max(1, waste.data.totalPages)} onPage={setPage} disabled={waste.isFetching} />
        </div>
      )}
    </section>
  )
}

type DraftRow = { id: string; inventoryItemId: string; label: string; quantity: string; unitPrice: string; note: string }
const newRow = (): DraftRow => ({ id: crypto.randomUUID(), inventoryItemId: '', label: '', quantity: '', unitPrice: '', note: '' })
const bulkIntentSchema = z.object({ movement: bulkMovementSchema, labels: z.record(z.string(), z.string().max(500)) })
type BulkIntent = z.infer<typeof bulkIntentSchema>

export function InventoryBulkTab() {
  const { t } = useTranslation()
  const { employee, access } = useOutletContext<Session>()
  const storageKey = pendingIntentKey(employee.id, 'inventory.bulk')
  const [recovery] = useState(() => {
    try {
      const intent = readPendingIntent(storageKey, bulkIntentSchema)
      const legacy = !intent && Object.keys(sessionStorage).some(key =>
        key.startsWith(`${pendingOperationPrefix}private:/inventory/imports/bulk:`) ||
        key.startsWith(`${pendingOperationPrefix}private:/inventory/exports/bulk:`))
      return { intent, error: legacy }
    } catch { return { intent: null, error: true } }
  })
  const [pending, setPending] = useState(recovery.intent)
  const [type, setType] = useState<'IMPORT' | 'EXPORT'>(recovery.intent?.payload.movement.type ?? 'IMPORT')
  const [rows, setRows] = useState<DraftRow[]>(() => recovery.intent
    ? recovery.intent.payload.movement.items.map(item => ({ ...item, id: crypto.randomUUID(), unitPrice: 'unitPrice' in item ? item.unitPrice : '', label: recovery.intent!.payload.labels[item.inventoryItemId] ?? item.inventoryItemId }))
    : [newRow()])
  const [search, setSearch] = useState('')
  const [keyword, setKeyword] = useState('')
  const [review, setReview] = useState<BulkMovement | null>(recovery.intent?.payload.movement ?? null)
  const [validation, setValidation] = useState('')
  const client = useQueryClient()
  const flight = useRef(false)
  const canAdjust = access.has('/inventory_stock_adjust')
  const options = useQuery({ queryKey: ['private', employee.id, 'inventory-bulk-options', keyword], queryFn: ({ signal }) => getInventoryItems({ itemPerPage: 100, keyword: keyword || undefined }, signal), enabled: canAdjust && !pending && !recovery.error })
  const mutation = useMutation({
    retry: false,
    mutationFn: (intent: PendingIntent<BulkIntent>) => bulkMoveStock(intent.payload.movement, intent.idempotencyKey),
    onSuccess: () => { sessionStorage.removeItem(storageKey); setPending(null) },
    onError: (error, intent) => {
      if (!intent.uncertain && error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        sessionStorage.removeItem(storageKey); setPending(null); setReview(null)
      } else {
        const unknown = { ...intent, uncertain: true }
        setPending(unknown)
        try { writePendingIntent(storageKey, unknown) } catch { setValidation(t('inventory.movement.storageFailed')) }
      }
    },
    onSettled: () => {
      flight.current = false
      for (const key of ['inventory-items', 'inventory-transactions', 'inventory-reorder-alerts']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  const edit = (id: string, change: Partial<DraftRow>) => setRows(rows.map(row => row.id === id ? { ...row, ...change } : row))
  if (!canAdjust) return null
  if (recovery.error) return <p role="alert" className="border-l-2 border-destructive p-3 text-sm text-destructive">{t('inventory.movement.corrupt')}</p>
  const expired = pending && isPendingIntentExpired(pending)
  return <section aria-label="Nhập xuất nhiều nguyên liệu" className="space-y-4">
    <div className="flex flex-wrap gap-3">
      <label className="flex items-center gap-2"><input type="radio" name="movement-type" checked={type === 'IMPORT'} disabled={Boolean(review)} onChange={() => setType('IMPORT')} />Nhập kho</label>
      <label className="flex items-center gap-2"><input type="radio" name="movement-type" checked={type === 'EXPORT'} disabled={Boolean(review)} onChange={() => setType('EXPORT')} />Xuất kho</label>
    </div>
    {!review && <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setKeyword(search.trim()) }}>
      <Input className="min-w-0 flex-1" value={search} onChange={e => setSearch(e.target.value)} aria-label="Tìm nguyên liệu cho lô" />
      <Button type="submit" variant="outline"><Search size={16} />Tìm nguyên liệu</Button>
    </form>}
    {options.isError && <p role="alert">{errorMessage(options.error)}</p>}
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault()
      if (flight.current || mutation.isPending || mutation.isSuccess) return
      if (pending && isPendingIntentExpired(pending)) { setValidation(t('inventory.movement.expired')); return }
      if (review) {
        const intent = pending ?? { payload: bulkIntentSchema.parse({ movement: review, labels: Object.fromEntries(rows.map(row => [row.inventoryItemId, row.label])) }), idempotencyKey: crypto.randomUUID(), createdAt: Date.now() }
        try { writePendingIntent(storageKey, { ...intent, uncertain: true }) }
        catch { setValidation(t('inventory.movement.storageFailed')); return }
        setPending(intent); setValidation(''); flight.current = true; mutation.mutate(intent); return
      }
      const parsed = bulkMovementSchema.safeParse({ type, items: rows.map(({ inventoryItemId, quantity, unitPrice, note }) => ({ inventoryItemId, quantity, note, ...(type === 'IMPORT' ? { unitPrice } : {}) })) })
      if (parsed.success) { mutation.reset(); setReview(parsed.data); setValidation('') } else setValidation(parsed.error.issues[0]?.message ?? 'Dữ liệu chưa hợp lệ')
    }}>
      <fieldset disabled={Boolean(review) || Boolean(pending) || mutation.isPending} className="space-y-3">
        {rows.map((row, index) => <div key={row.id} className="grid gap-3 border-b border-border py-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Nguyên liệu {index + 1}<select aria-label={`Nguyên liệu ${index + 1}`} required className="mt-1 block h-10 w-full rounded border border-border p-2" value={row.inventoryItemId} onChange={e => {
            const item = options.data?.list.find(item => item.id === e.target.value)
            edit(row.id, { inventoryItemId: e.target.value, label: item ? item.name + ' (' + (item.unit?.name ?? '') + ')' : '' })
          }}><option value="">Chọn nguyên liệu</option>
            {row.inventoryItemId && !options.data?.list.some(item => item.id === row.inventoryItemId) && <option value={row.inventoryItemId}>{row.label}</option>}
            {options.data?.list.map(item => <option key={item.id} value={item.id}>{item.name} ({item.unit?.name})</option>)}
          </select></label>
          <label className="text-sm">Số lượng {index + 1}<Input required inputMode="decimal" value={row.quantity} onChange={e => edit(row.id, { quantity: e.target.value })} /></label>
          {type === 'IMPORT' && <label className="text-sm">Đơn giá {index + 1}<Input required inputMode="decimal" value={row.unitPrice} onChange={e => edit(row.id, { unitPrice: e.target.value })} /></label>}
          <div className="flex items-end gap-2"><label className="min-w-0 flex-1 text-sm">Lý do {index + 1}<Input required minLength={3} maxLength={500} value={row.note} onChange={e => edit(row.id, { note: e.target.value })} /></label>
            <Button type="button" variant="outline" aria-label={'Xóa dòng ' + (index + 1)} title="Xóa dòng" disabled={rows.length === 1} onClick={() => setRows(rows.filter(item => item.id !== row.id))}><Trash2 size={16} /></Button>
          </div>
        </div>)}
        <Button type="button" variant="outline" disabled={rows.length >= 100} onClick={() => setRows([...rows, newRow()])}><Plus size={16} />Thêm dòng</Button>
      </fieldset>
      {validation && <p role="alert">{validation}</p>}
      {review && <p role="status">{type === 'IMPORT' ? 'Nhập' : 'Xuất'} {review.items.length} nguyên liệu. Xác nhận số lượng và lý do bên trên.</p>}
      {pending && <p role={expired ? 'alert' : 'status'}>{t(expired ? 'inventory.movement.expired' : 'inventory.movement.uncertain')}</p>}
      {mutation.isError && <p role="alert">{errorMessage(mutation.error)}</p>}
      {mutation.isSuccess ? <>
        <p role="status">Đã ghi nhận {mutation.data.length} giao dịch kho.</p>
        <Button type="button" variant="outline" onClick={() => { mutation.reset(); setReview(null); setRows([newRow()]) }}>Lô mới</Button>
      </> : <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending || Boolean(expired) || (!pending && (options.isPending || options.isError))}><Check size={16} />{pending ? 'Gửi lại cùng lô' : review ? 'Xác nhận ghi sổ' : 'Kiểm tra lô'}</Button>
        {review && !pending && !mutation.isPending && !mutation.isError && <Button type="button" variant="outline" onClick={() => setReview(null)}>Sửa lô</Button>}
      </div>}
    </form>
  </section>
}
