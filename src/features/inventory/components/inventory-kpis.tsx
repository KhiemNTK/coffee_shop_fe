import { AlertTriangle, FileText, PackageCheck } from 'lucide-react'
import { OperationsSummary } from '../../../shared/ui'

export function InventoryKpis({
  totalItems,
  alertCount,
  categoriesCount,
}: {
  totalItems?: number
  alertCount?: number
  categoriesCount?: number
}) {
  return (
    <OperationsSummary
      label="Tổng quan tồn kho"
      variant="cards"
      metrics={[
        { label: 'Nguyên liệu khớp bộ lọc', value: totalItems ?? '—', icon: PackageCheck },
        {
          label: 'Nguyên liệu cần nhập',
          value: alertCount ?? '—',
          icon: AlertTriangle,
          tone: alertCount ? 'warning' : undefined,
        },
        {
          label: 'Nhóm nguyên liệu',
          value: categoriesCount ?? '—',
          icon: FileText,
        },
      ]}
    />
  )
}
