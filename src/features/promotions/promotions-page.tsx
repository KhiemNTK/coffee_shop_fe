import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { Ticket, Plus, RefreshCw } from 'lucide-react'
import {
  getPromotions,
  promotionKeys,
  type Promotion,
  type PromotionStatus,
  type DiscountType,
} from './promotions.api'
import { errorMessage } from '../../shared/api/client'
import type { Session } from '../auth/session'
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '../../shared/ui'
import { StaffVouchersTab } from '../vouchers/staff-vouchers-tab'
import { PromotionsListView } from './components/promotions-list-view'
import { PromotionEditorModal, PromotionCommandModal } from './components/promotion-modals'
import { PromotionPublicationModal } from './components/promotion-publication-modal'
import { storefrontPromotionKey } from './storefront-promotion.api'

export default function PromotionsPage() {
  const { t } = useTranslation()
  const session = useOutletContext<Session>()
  const canPromotions = session.access.has('/promotions_read')
  const canVouchers = session.access.has('/vouchers_read')
  const [selected, setSelected] = useState(canPromotions ? 'promotions' : 'vouchers')
  const tab = selected === 'promotions' && canPromotions ? 'promotions' : canVouchers ? 'vouchers' : 'promotions'
  return <Tabs value={tab} onValueChange={setSelected}>
    <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-6">
      <TabsList aria-label={t('voucher.salesTabs')}>
        {canPromotions && <TabsTrigger value="promotions">{t('voucher.promotionsTab')}</TabsTrigger>}
        {canVouchers && <TabsTrigger value="vouchers">{t('voucher.campaigns')}</TabsTrigger>}
      </TabsList>
    </div>
    {canPromotions && <TabsContent value="promotions"><InvoicePromotions /></TabsContent>}
    {canVouchers && <TabsContent value="vouchers"><StaffVouchersTab /></TabsContent>}
  </Tabs>
}

function InvoicePromotions() {
  const client = useQueryClient()
  const session = useOutletContext<Session>()
  const employeeId = session.employee.id
  const access = session.access
  const canCreate = access.has('/promotions_create')
  const canUpdate = access.has('/promotions_update')
  const canDelete = access.has('/promotions_delete')
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<PromotionStatus | 'ALL'>('ALL')
  const [discountType, setDiscountType] = useState<DiscountType | 'ALL'>('ALL')
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const [sortBy, setSortBy] = useState<'createdAt' | 'name' | 'endDate'>('createdAt')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [createOpen, setCreateOpen] = useState(false)
  const [publicationId, setPublicationId] = useState<string | null>(null)
  const [editTarget, setEditTarget] = useState<Promotion | null>(null)
  const [command, setCommand] = useState<{
    kind: 'delete' | 'restore'
    promotion: Promotion
  } | null>(null)

  useEffect(() => {
    if (keyword.trim() === search) return
    const timer = window.setTimeout(() => {
      setSearch(keyword.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [keyword, search])
  const query = useQuery({
    queryKey: [
      ...promotionKeys.list(employeeId),
      page,
      search,
      status,
      discountType,
      includeDeleted,
      sortBy,
      sortOrder,
    ],
    queryFn: ({ signal }) =>
      getPromotions(
        {
          page,
          itemPerPage: 12,
          keyword: search || undefined,
          status: status === 'ALL' ? undefined : status,
          discountType: discountType === 'ALL' ? undefined : discountType,
          includeDeleted,
          sortBy,
          sortOrder,
        },
        signal,
      ),
    staleTime: 15_000,
  })
  function invalidate() {
    void client.invalidateQueries({ queryKey: storefrontPromotionKey })
    void client.invalidateQueries({ queryKey: promotionKeys.list(employeeId) })
    void client.invalidateQueries({ queryKey: promotionKeys.active(employeeId) })
    void client.invalidateQueries({ queryKey: ['private', employeeId, 'pos-quote'] })
  }
  const modalProps = { employeeId, onSettled: invalidate }
  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Ticket size={24} aria-hidden="true" className="shrink-0" />
          Khuyến mãi hóa đơn
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="min-h-10"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Làm mới
          </Button>
          {canCreate && (
            <Button size="sm" className="min-h-10" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              Tạo khuyến mãi mới
            </Button>
          )}
        </div>
      </header>
      {query.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 border border-destructive rounded-md p-3 text-sm"
        >
          <p>{errorMessage(query.error)}</p>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            <RefreshCw size={16} aria-hidden="true" />
            Tải lại danh sách
          </Button>
        </div>
      )}
      <PromotionsListView
        promotionsData={query.data}
        isLoading={query.isPending}
        hasError={query.isError}
        keyword={keyword}
        onKeywordChange={setKeyword}
        status={status}
        onStatusChange={setStatus}
        discountType={discountType}
        onDiscountTypeChange={setDiscountType}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        includeDeleted={includeDeleted}
        onIncludeDeletedChange={setIncludeDeleted}
        page={page}
        onPageChange={setPage}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
        onCreateClick={() => setCreateOpen(true)}
        onEditClick={setEditTarget}
        onPublishClick={(promotion) => setPublicationId(promotion.id)}
        onDeleteClick={(promotion) => setCommand({ kind: 'delete', promotion })}
        onRestoreClick={(promotion) => setCommand({ kind: 'restore', promotion })}
      />
      {canCreate && createOpen && (
        <PromotionEditorModal
          {...modalProps}
          onClose={() => setCreateOpen(false)}
          onSuccess={() => setCreateOpen(false)}
        />
      )}
      {canUpdate && publicationId && <PromotionPublicationModal
        employeeId={employeeId} promotionId={publicationId}
        onClose={() => setPublicationId(null)} onSettled={invalidate} />}
      {canUpdate && editTarget && (
        <PromotionEditorModal
          key={editTarget.id}
          {...modalProps}
          promotionId={editTarget.id}
          onClose={() => setEditTarget(null)}
          onSuccess={() => setEditTarget(null)}
        />
      )}
      {command && (command.kind === 'delete' ? canDelete : canUpdate) && (
        <PromotionCommandModal
          key={command.kind + command.promotion.id}
          {...modalProps}
          kind={command.kind}
          promotionId={command.promotion.id}
          onClose={() => setCommand(null)}
          onSuccess={() => setCommand(null)}
        />
      )}
    </div>
  )
}
