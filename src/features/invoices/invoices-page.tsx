import { decimalAmount, minorAmount } from '@/shared/lib/money'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import type { Session } from '../auth/session'
import { Receipt, RefreshCw } from 'lucide-react'
import {
  getInvoices,
  type InvoicesFilters,
  type Invoice,
} from './invoices.api'
import { Button, cn } from '../../shared/ui'
import { InvoicesKpis } from './components/invoices-kpis'
import { InvoicesListTable } from './components/invoices-list-table'
import { InvoiceDetailDialog } from './components/invoice-detail-dialog'
import { useDebouncedSearch } from '../../shared/lib/use-debounced-search'
import { getCurrentShift } from '../cashier-shifts/cashier-shifts.api'

const EMPTY_INVOICES: Invoice[] = []

export default function InvoicesPage() {
  const { employee, access } = useOutletContext<Session>()
  const queryClient = useQueryClient()

  // Filters state
  const [filters, setFilters] = useState<InvoicesFilters>({
    page: 1,
    itemPerPage: 15,
    paymentStatus: '',
    paymentMethod: '',
  })
  const [searchKeyword, setSearchKeyword] = useState('')
  const keyword = useDebouncedSearch(searchKeyword)
  const isSearchPending = keyword !== searchKeyword.trim()
  const dateRangeInvalid = !!filters.createdFrom && !!filters.createdTo && filters.createdFrom > filters.createdTo
  const currentShift = useQuery({
    queryKey: ['private', employee.id, 'cashier-shift', 'current'],
    queryFn: ({ signal }) => getCurrentShift(signal),
    enabled: access.has('/cashier-shifts_current'),
  })

  // Detail Modal state
  const [params, setParams] = useSearchParams()
  const parsedInvoiceId = z.uuid().safeParse(params.get('invoiceId'))
  const selectedInvoiceId = parsedInvoiceId.success ? parsedInvoiceId.data : null
  function setSelectedInvoiceId(id: string | null) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (id) next.set('invoiceId', id)
      else next.delete('invoiceId')
      return next
    }, { replace: true })
  }

  // Query Invoices
  const invoicesQuery = useQuery({
    queryKey: ['private', employee.id, 'invoices', { ...filters, keyword }],
    queryFn: ({ signal }) => getInvoices({ ...filters, keyword: keyword || undefined }, signal),
    enabled: !dateRangeInvalid && !isSearchPending,
  })

  // Quick statistics calculation from current page/data
  const data = !dateRangeInvalid && !isSearchPending ? invoicesQuery.data : undefined
  const invoices = data?.list ?? EMPTY_INVOICES
  const totalPaidAmount = invoices
    .filter((inv) => ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(inv.paymentStatus))
    .reduce((sum, inv) => sum + minorAmount(inv.totalAmount), 0n)
  const unpaidCount = invoices.filter((inv) => inv.paymentStatus === 'UNPAID').length
  const voidedCount = invoices.filter((inv) => ['VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(inv.paymentStatus)).length

  return (
    <div className="@container mx-auto min-w-0 max-w-[100rem] space-y-5 pb-8">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Receipt className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Hóa đơn & thanh toán
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Tra cứu hóa đơn và theo dõi thanh toán
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void invoicesQuery.refetch()}
            disabled={invoicesQuery.isFetching || dateRangeInvalid || isSearchPending}
            className="min-h-10 gap-2 text-sm font-medium"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', invoicesQuery.isFetching && 'animate-spin')} />
            Làm mới
          </Button>
        </div>
      </header>

      {/* Overview Stats Cards */}
      {data && !invoicesQuery.isError && <InvoicesKpis
        totalPaidAmount={decimalAmount(totalPaidAmount)}
        totalItems={data.totalItems}
        unpaidCount={unpaidCount}
        voidedCount={voidedCount}
      />}

      {/* Main Table and Filters */}
      <InvoicesListTable
        filters={filters}
        setFilters={setFilters}
        searchKeyword={searchKeyword}
        setSearchKeyword={(value) => { setSearchKeyword(value); setFilters(previous => ({ ...previous, page: 1 })) }}
        displayList={invoices}
        dateRangeInvalid={dateRangeInvalid}
        shiftFilter={access.has('/cashier-shifts_current') && <div className="grid gap-2">
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={!!filters.shiftId}
              disabled={!filters.shiftId && (!currentShift.data || currentShift.isFetching || currentShift.isError)}
              onChange={event => setFilters(previous => ({ ...previous, shiftId: event.target.checked ? currentShift.data?.id : undefined, page: 1 }))} />
            Ca hiện tại của tôi
          </label>
          {currentShift.isError && <Button type="button" variant="outline" size="sm" onClick={() => void currentShift.refetch()}>Tải lại ca đang mở</Button>}
        </div>}
        data={data}
        isLoading={!dateRangeInvalid && (isSearchPending || invoicesQuery.isLoading)}
        isError={!dateRangeInvalid && !isSearchPending && invoicesQuery.isError}
        error={invoicesQuery.error}
        isFetching={invoicesQuery.isFetching}
        onRefetch={() => void invoicesQuery.refetch()}
        onSelectInvoice={(id) => setSelectedInvoiceId(id)}
      />

      {/* Invoice Detail & Payment Gateway Modal */}
      {selectedInvoiceId && (
        <InvoiceDetailDialog
          invoiceId={selectedInvoiceId}
          onClose={() => setSelectedInvoiceId(null)}
          onUpdated={() => {
            void queryClient.invalidateQueries({ queryKey: ['private', employee.id, 'invoices'] })
          }}
        />
      )}
    </div>
  )
}
