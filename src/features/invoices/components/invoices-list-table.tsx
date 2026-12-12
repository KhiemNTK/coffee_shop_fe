import { formatPrice } from '@/shared/lib/format'
import { AlertCircle, Eye, FilterX, Receipt, RefreshCw, Search } from 'lucide-react'
import type { Dispatch, SetStateAction, ReactNode } from 'react'
import type {
  InvoicesFilters,
  InvoicesResponse,
  Invoice,
  PaymentMethod,
  PaymentStatus,
} from '../invoices.api'
import { formatStoreDateTime, fromStoreLocal, toStoreLocal } from '../../../shared/lib/store-time'
import { errorMessage } from '../../../shared/api/client'
import { Button, cn, Input } from '../../../shared/ui'
import { Pagination } from '../../../shared/ui/pagination'
import { PaymentMethodBadge, PaymentStatusBadge } from './invoice-badges'

interface InvoicesListTableProps {
  filters: InvoicesFilters
  setFilters: Dispatch<SetStateAction<InvoicesFilters>>
  searchKeyword: string
  setSearchKeyword: (val: string) => void
  displayList: Invoice[]
  data?: InvoicesResponse
  isLoading: boolean
  isError: boolean
  error: unknown
  isFetching: boolean
  onRefetch: () => void
  onSelectInvoice: (id: string) => void
  dateRangeInvalid: boolean
  shiftFilter?: ReactNode
}

const filterInput = 'h-11 min-w-0 w-full rounded-lg bg-background text-sm'
const filterSelect = cn(filterInput, 'border border-input ps-3 pe-7 focus-visible:outline-2 focus-visible:outline-ring')
const headCell = 'px-3 py-3 font-semibold first:pl-5 last:pr-5'
const cell = 'min-w-0 @min-[58rem]:table-cell @min-[58rem]:px-3 @min-[58rem]:py-3 @min-[58rem]:first:pl-5 @min-[58rem]:last:pr-5'

export function InvoicesListTable({
  filters,
  setFilters,
  searchKeyword,
  setSearchKeyword,
  displayList,
  data,
  isLoading,
  isError,
  error,
  isFetching,
  onRefetch,
  onSelectInvoice,
  dateRangeInvalid,
  shiftFilter,
}: InvoicesListTableProps) {
  const hasFilters = Boolean(
    searchKeyword.trim() || filters.paymentStatus || filters.paymentMethod ||
      filters.createdFrom || filters.createdTo || filters.shiftId,
  )
  function clearFilters() {
    setSearchKeyword('')
    setFilters({
      page: 1,
      itemPerPage: filters.itemPerPage,
      paymentStatus: '',
      paymentMethod: '',
    })
  }

  return (
    <section aria-label="Danh sách hóa đơn" className="min-w-0 rounded-2xl border border-border bg-card shadow-xs">
      <div className="space-y-3 border-b border-border p-4 sm:p-5">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Danh sách hóa đơn</h2>
          {hasFilters && (
            <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={clearFilters}>
              <FilterX size={15} aria-hidden="true" />
              Xóa bộ lọc
            </Button>
          )}
        </div>
        <div className="grid items-end gap-3 @min-[25rem]:grid-cols-2 @min-[46rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="grid min-w-0 gap-1.5 text-xs font-medium @min-[25rem]:col-span-2 @min-[46rem]:col-span-1">
            <span>Tìm hóa đơn</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                maxLength={120}
                placeholder="Mã hóa đơn, bàn, nhân viên…"
                value={searchKeyword}
                onChange={(event) => setSearchKeyword(event.target.value)}
                className={cn(filterInput, 'pl-9 text-foreground')}
              />
            </div>
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium">
            <span>Trạng thái thanh toán</span>
            <select
              value={filters.paymentStatus ?? ''}
              onChange={(event) =>
                setFilters((previous) => ({
                  ...previous,
                  paymentStatus: event.target.value as PaymentStatus | '',
                  page: 1,
                }))
              }
              className={filterSelect}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="UNPAID">Chờ thanh toán</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="PARTIALLY_REFUNDED">Hoàn một phần</option>
              <option value="REFUNDED">Hoàn toàn bộ</option>
              <option value="VOIDED">Đã hủy</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium">
            <span>Phương thức</span>
            <select
              value={filters.paymentMethod ?? ''}
              onChange={(event) =>
                setFilters((previous) => ({
                  ...previous,
                  paymentMethod: event.target.value as PaymentMethod | '',
                  page: 1,
                }))
              }
              className={filterSelect}
            >
              <option value="">Tất cả phương thức</option>
              <option value="CASH">Tiền mặt</option>
              <option value="TRANSFER">Chuyển khoản</option>
              <option value="CARD">Thẻ</option>
            </select>
          </label>
        </div>
        <div className="grid items-end gap-3 @min-[22rem]:grid-cols-2 @min-[46rem]:grid-cols-[minmax(0,12rem)_minmax(0,12rem)_minmax(0,1fr)]">
          {(['createdFrom', 'createdTo'] as const).map((field) => (
            <label key={field} className="grid min-w-0 gap-1.5 text-xs font-medium">
              <span>
                {field === 'createdFrom' ? 'Từ ngày (giờ Việt Nam)' : 'Đến ngày (giờ Việt Nam)'}
              </span>
              <Input
                type="date"
                max="9999-12-31"
                className={cn(filterInput, 'text-foreground')}
                value={filters[field] ? toStoreLocal(new Date(filters[field]!)).slice(0, 10) : ''}
                onChange={(event) => {
                  const value = event.target.value
                  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return
                  const start = value ? fromStoreLocal(`${value}T00:00`) : null
                  const at = start
                    ? new Date(
                        start.getTime() + (field === 'createdTo' ? 86_400_000 - 1 : 0),
                      ).toISOString()
                    : undefined
                  setFilters((previous) => ({ ...previous, [field]: at, page: 1 }))
                }}
              />
            </label>
          ))}
          {shiftFilter && <div className="@min-[22rem]:col-span-2 @min-[46rem]:col-span-1">{shiftFilter}</div>}
        </div>
      </div>
      {dateRangeInvalid && (
        <p role="alert" className="m-4 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.
        </p>
      )}
      {isLoading && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 px-4 py-14 text-sm text-muted-foreground"
        >
          <RefreshCw size={18} className="animate-spin" aria-hidden="true" />
          Đang tải danh sách hóa đơn…
        </div>
      )}
      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 m-4 rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <span className="flex items-center gap-2">
            <AlertCircle size={18} aria-hidden="true" />
            {errorMessage(error)}
          </span>
          <Button variant="outline" size="sm" onClick={onRefetch} disabled={isFetching}>
            <RefreshCw size={16} aria-hidden="true" />
            Thử lại
          </Button>
        </div>
      )}
      {data && !isError && (displayList.length ? (
        <>
          <div aria-busy={isFetching}>
            <table role="table" aria-label="Hóa đơn" className="block w-full border-collapse text-left text-sm @min-[58rem]:table @min-[58rem]:table-fixed">
              <thead role="rowgroup" className="sr-only border-b border-border bg-muted/50 text-xs text-muted-foreground @min-[58rem]:not-sr-only @min-[58rem]:table-header-group">
                <tr role="row">
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[19%]')}>Mã hóa đơn</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[14%]')}>Bàn / Đơn</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[15%]')}>Thời gian</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[12%]')}>Thu ngân</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[11%]')}>Phương thức</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[12%]')}>Trạng thái</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[11%] text-right')}>Tổng tiền</th>
                  <th role="columnheader" scope="col" className={cn(headCell, 'w-[6%] text-right')}><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="block divide-y divide-border @min-[58rem]:table-row-group">
                {displayList.map((invoice) => (
                  <tr
                    key={invoice.id}
                    role="row"
                    tabIndex={0}
                    aria-label={`Chi tiết hóa đơn ${invoice.invoiceNumber}`}
                    className="grid cursor-pointer grid-cols-[minmax(0,1fr)_minmax(0,45%)] items-center gap-x-2 gap-y-2.5 px-4 py-3.5 transition-colors hover:bg-muted/35 focus-visible:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @min-[58rem]:table-row"
                    onClick={() => onSelectInvoice(invoice.id)}
                    onKeyDown={(event) => {
                      if (
                        event.target === event.currentTarget &&
                        (event.key === 'Enter' || event.key === ' ')
                      ) {
                        event.preventDefault()
                        onSelectInvoice(invoice.id)
                      }
                    }}
                  >
                    <td role="cell" className={cn(cell, 'col-start-1 row-start-1 font-mono text-xs font-semibold text-foreground')}>
                      <span className="block [overflow-wrap:anywhere]">
                        {invoice.invoiceNumber}
                      </span>
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-1 row-start-2 font-medium')}>
                      <span className="block [overflow-wrap:anywhere]">
                        {(invoice.documentSnapshot
                          ? invoice.documentSnapshot.tableName
                          : invoice.orderSession?.table?.name) ?? 'Mang đi / Quầy'}
                      </span>
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-1 row-start-3 text-xs tabular-nums text-muted-foreground')}>
                      {formatStoreDateTime(invoice.createdAt)}
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-1 row-start-4 text-xs text-muted-foreground')}>
                      <span className="block [overflow-wrap:anywhere]">
                        {invoice.documentSnapshot?.issuedByName ??
                          invoice.employee?.fullName ??
                          'Hệ thống'}
                      </span>
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-2 row-start-3 justify-self-end')}>
                      <PaymentMethodBadge method={invoice.paymentMethod} />
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-2 row-start-1 justify-self-end')}>
                      <PaymentStatusBadge status={invoice.paymentStatus} />
                    </td>
                    <td role="cell" className={cn(cell, 'col-start-2 row-start-2 text-right font-bold tabular-nums [overflow-wrap:anywhere]')}>
                      {formatPrice(invoice.totalAmount)}
                    </td>
                    <td
                      role="cell"
                      className={cn(cell, 'col-start-2 row-start-4 justify-self-end text-right')}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-10 gap-1.5 px-2.5 @min-[58rem]:min-h-8 @min-[58rem]:w-8 @min-[58rem]:px-0"
                        title="Xem chi tiết & Thanh toán"
                        aria-label={`Xem chi tiết hóa đơn ${invoice.invoiceNumber}`}
                        onClick={() => onSelectInvoice(invoice.id)}
                      >
                        <Eye size={16} aria-hidden="true" />
                        <span className="@min-[58rem]:hidden">Chi tiết</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
            <span>
              Hiển thị {displayList.length} / {data.totalItems} hóa đơn
            </span>
            <Pagination
              page={filters.page ?? 1}
              totalPages={data.totalPages}
              disabled={isFetching}
              onPage={(page) => setFilters((previous) => ({ ...previous, page }))}
            />
          </div>
        </>
      ) : (
        <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
          <span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground">
            <Receipt size={19} aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold">
            {hasFilters ? 'Không tìm thấy hóa đơn nào phù hợp với bộ lọc.' : 'Chưa có hóa đơn'}
          </p>
          {hasFilters && <p className="text-sm text-muted-foreground">Thử đổi từ khóa hoặc khoảng ngày.</p>}
        </div>
      ))}
    </section>
  )
}
