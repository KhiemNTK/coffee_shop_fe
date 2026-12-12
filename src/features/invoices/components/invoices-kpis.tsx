import { formatPrice } from '@/shared/lib/format'
import { Ban, Clock, Coins, FileText } from 'lucide-react'

export function InvoicesKpis({ totalPaidAmount, totalItems, unpaidCount, voidedCount }: {
  totalPaidAmount: string; totalItems: number; unpaidCount: number; voidedCount: number
}) {
  const stats = [
    { label: 'Giá trị HĐ đã thanh toán trước hoàn · trang này', value: formatPrice(totalPaidAmount), icon: Coins, color: 'text-foreground' },
    { label: 'Hóa đơn theo bộ lọc', value: String(totalItems), icon: FileText, color: 'text-foreground' },
    { label: 'Chờ thanh toán · trang này', value: String(unpaidCount), icon: Clock, color: 'text-amber-800 dark:text-amber-300' },
    { label: 'Hủy / hoàn tiền · trang này', value: String(voidedCount), icon: Ban, color: 'text-rose-800 dark:text-rose-300' },
  ]
  return <dl aria-label="Tổng quan hóa đơn" className="grid grid-cols-2 gap-2.5 @min-[48rem]:grid-cols-4 sm:gap-3">
    {stats.map(({ label, value, icon: Icon, color }) => <div key={label} className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-card p-3 shadow-xs sm:p-4">
      <dt className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium leading-snug text-muted-foreground">
        <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted ${color}`}>
          <Icon size={15} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 basis-24">{label}</span>
      </dt>
      <dd className={`mt-auto text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl ${color}`}>{value}</dd>
    </div>)}
  </dl>
}
