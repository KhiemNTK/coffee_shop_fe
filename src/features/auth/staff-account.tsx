import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getPermissionLabel } from '../../shared/auth/permission-label'
import { roleLabel } from '@/shared/auth/role-label'
import { useOutletContext } from 'react-router-dom'
import {
  Banknote,
  ChefHat,
  ChevronDown,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Package,
  Search,
  Settings,
  Shield,
  User,
  Users2,
  UtensilsCrossed,
} from 'lucide-react'
import type { Session } from './session'
import { GoogleAccount } from './google-account'
import { Badge, Button, cn, Input } from '@/shared/ui'

// Categorization helper for permission keys
interface PermissionCategory {
  id: string
  name: string
  icon: typeof KeyRound
  color: string
  bgLight: string
  match: (key: string) => boolean
}

const PERMISSION_CATEGORIES: PermissionCategory[] = [
  {
    id: 'pos',
    name: 'Bán hàng & POS',
    icon: UtensilsCrossed,
    color: 'text-amber-700 dark:text-amber-400',
    bgLight: 'bg-amber-500/10 border-amber-500/20',
    match: (k) =>
      k.startsWith('/dining-tables') ||
      k.startsWith('/orders_sessions') ||
      k.startsWith('/orders_lines') ||
      k.startsWith('/orders_tables') ||
      k.startsWith('/orders'),
  },
  {
    id: 'kds',
    name: 'Bếp & KDS',
    icon: ChefHat,
    color: 'text-rose-700 dark:text-rose-400',
    bgLight: 'bg-rose-500/10 border-rose-500/20',
    match: (k) => k.startsWith('/kitchen') || k.startsWith('/kds'),
  },
  {
    id: 'cashier',
    name: 'Thu ngân & Ca làm việc',
    icon: Banknote,
    color: 'text-emerald-700 dark:text-emerald-400',
    bgLight: 'bg-emerald-500/10 border-emerald-500/20',
    match: (k) =>
      k.startsWith('/cashier') ||
      k.startsWith('/payments') ||
      k.startsWith('/invoices') ||
      k.startsWith('/cash'),
  },
  {
    id: 'inventory',
    name: 'Kho & Nguyên vật liệu',
    icon: Package,
    color: 'text-blue-700 dark:text-blue-400',
    bgLight: 'bg-blue-500/10 border-blue-500/20',
    match: (k) =>
      k.startsWith('/inventory') ||
      k.startsWith('/ingredients') ||
      k.startsWith('/categories') ||
      k.startsWith('/products') ||
      k.startsWith('/menu'),
  },
  {
    id: 'hr',
    name: 'Nhân sự & Phân quyền',
    icon: Users2,
    color: 'text-purple-700 dark:text-purple-400',
    bgLight: 'bg-purple-500/10 border-purple-500/20',
    match: (k) =>
      k.startsWith('/employees') ||
      k.startsWith('/roles') ||
      k.startsWith('/permissions') ||
      k.startsWith('/positions'),
  },
  {
    id: 'reports',
    name: 'Báo cáo & Kiểm toán',
    icon: FileSpreadsheet,
    color: 'text-indigo-700 dark:text-indigo-400',
    bgLight: 'bg-indigo-500/10 border-indigo-500/20',
    match: (k) =>
      k.startsWith('/audit') ||
      k.startsWith('/reports') ||
      k.startsWith('/logs') ||
      k.startsWith('/metrics'),
  },
  {
    id: 'system',
    name: 'Hệ thống & Cấu hình',
    icon: Settings,
    color: 'text-slate-700 dark:text-slate-300',
    bgLight: 'bg-slate-500/10 border-slate-500/20',
    match: (k) =>
      k.startsWith('/auth') ||
      k.startsWith('/settings') ||
      k.startsWith('/system') ||
      k.startsWith('/stores') ||
      k.startsWith('/printing'),
  },
]

function getInitials(name: string): string {
  if (!name) return 'NV'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  const first = parts[0]![0] ?? ''
  const last = parts[parts.length - 1]![0] ?? ''
  return (first + last).toUpperCase()
}

export default function StaffAccount() {
  const { t: translate, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'vi'
  const { employee, authorization } = useOutletContext<Session>()
  const totalPermissions = authorization.permissionKeys.length
  const id = useId()
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  const groups = useMemo(() => {
    const other: PermissionCategory = {
      id: 'other',
      name: 'Quyền hạn khác',
      icon: KeyRound,
      color: 'text-muted-foreground',
      bgLight: 'bg-muted border-border',
      match: () => true,
    }
    const grouped = [...PERMISSION_CATEGORIES, other].map(category => ({
      ...category,
      keys: [] as string[],
    }))
    for (const key of authorization.permissionKeys) {
      grouped.find(category => category.match(key))?.keys.push(key)
    }
    return grouped.filter(group => group.keys.length > 0)
  }, [authorization.permissionKeys])

  const term = searchQuery.toLowerCase().trim()
  const visibleGroups = groups
    .filter(group => selectedCategory === 'ALL' || group.id === selectedCategory)
    .map(group => ({
      ...group,
      keys: term
        ? group.keys.filter(key => (key + ' ' + getPermissionLabel(key, language)).toLowerCase().includes(term))
        : group.keys,
    }))
    .filter(group => group.keys.length > 0)
  const visibleKeys = visibleGroups.flatMap(group => group.keys)
  const details = [
    { label: 'Email', value: employee.email },
    { label: 'Tên đăng nhập', value: '@' + employee.username },
    { label: translate('auth.position'), value: employee.position?.name ?? translate('common.unavailable') },
    { label: translate('auth.roles'), value: authorization.roleNames.map(name => roleLabel(translate, name)).join(', ') || translate('common.unassigned') },
    { label: 'Mã nhân viên (ID)', value: employee.id, code: true },
  ]
  const panel = 'min-w-0 rounded-2xl border border-border bg-card shadow-xs'
  const sectionIcon = 'grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary dark:text-emerald-300'
  const viewButton = 'min-h-10 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary'

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-5">
      <header className={cn(panel, 'flex min-w-0 flex-wrap items-center gap-4 p-4 sm:p-5')}>
        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-xl bg-primary/10 text-xl font-bold text-primary dark:text-emerald-300">
          {getInitials(employee.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{translate('auth.staffAccount')}</p>
          <h1 className="mt-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{employee.fullName}</h1>
        </div>
        <Badge variant={employee.isActive ? 'success' : 'outline'} className="rounded-full">
          {employee.isActive ? 'Đang hoạt động' : 'Đã ngừng'}
        </Badge>
      </header>

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="grid min-w-0 items-start gap-5 md:grid-cols-2 xl:grid-cols-1">
          <section aria-labelledby="employee-information" className={panel}>
            <header className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
              <span className={sectionIcon}><User size={18} aria-hidden="true" /></span>
              <h2 id="employee-information" className="text-base font-semibold">{translate('auth.employeeDetails')}</h2>
            </header>
            <dl className="divide-y divide-border px-4 sm:px-5">
              {details.map(({ label, value, code }) => (
                <div key={label} className="grid min-w-0 gap-1 py-3 sm:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] sm:gap-3">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className={cn('min-w-0 text-sm font-medium [overflow-wrap:anywhere]', code && 'font-mono text-xs text-muted-foreground')}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="employee-security" className={panel}>
            <header className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
              <span className={sectionIcon}><Lock size={18} aria-hidden="true" /></span>
              <h2 id="employee-security" className="text-base font-semibold">Bảo mật &amp; Liên kết tài khoản</h2>
            </header>
            <div className="p-4 sm:p-5"><GoogleAccount linked={employee.googleLinked} /></div>
          </section>
        </div>

        <section aria-labelledby="employee-permissions" className={cn(panel, 'overflow-hidden')}>
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className={sectionIcon}><Shield size={18} aria-hidden="true" /></span>
              <h2 id="employee-permissions" className="text-base font-semibold">Quyền hạn được cấp ({totalPermissions})</h2>
            </div>
            {totalPermissions > 0 && (
              <div role="group" aria-label="Cách hiển thị quyền" className="inline-flex shrink-0 gap-1 rounded-lg border border-border bg-muted/40 p-1">
                <button type="button" aria-pressed={viewMode === 'grouped'} onClick={() => setViewMode('grouped')}
                  className={cn(viewButton, viewMode === 'grouped' ? 'bg-card text-primary shadow-xs dark:text-emerald-300' : 'text-muted-foreground')}>
                  Theo nhóm
                </button>
                <button type="button" aria-pressed={viewMode === 'flat'} onClick={() => setViewMode('flat')}
                  className={cn(viewButton, viewMode === 'flat' ? 'bg-card text-primary shadow-xs dark:text-emerald-300' : 'text-muted-foreground')}>
                  Danh sách
                </button>
              </div>
            )}
          </header>

          {totalPermissions > 0 && (
            <div className="space-y-3 border-y border-border bg-muted/25 px-4 py-3 sm:px-5">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                <label className="min-w-0 space-y-1.5 text-sm font-medium">
                  <span className="block">Tìm quyền</span>
                  <span className="relative block">
                    <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="search" value={searchQuery} placeholder="Tìm theo tên hoặc mã quyền…"
                      onChange={event => { setSearchQuery(event.target.value); setExpanded({}) }}
                      className="h-11 pl-9"
                    />
                  </span>
                </label>
                <label className="min-w-0 space-y-1.5 text-sm font-medium">
                  <span className="block">Nhóm quyền</span>
                  <select value={selectedCategory} className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm"
                    onChange={event => { setSelectedCategory(event.target.value); setExpanded({}) }}>
                    <option value="ALL">Tất cả nhóm</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name} ({group.keys.length})</option>)}
                  </select>
                </label>
              </div>
              {(term || selectedCategory !== 'ALL') && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p role="status" className="text-xs tabular-nums text-muted-foreground">{visibleKeys.length} quyền phù hợp</p>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setSearchQuery(''); setSelectedCategory('ALL'); setExpanded({}) }}>
                    Bỏ bộ lọc
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="p-4 sm:p-5">
            {totalPermissions === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{translate('auth.noPermissions')}</p>
            ) : visibleKeys.length === 0 ? (
              <div className="space-y-2 py-8 text-center">
                <Search size={24} aria-hidden="true" className="mx-auto text-muted-foreground" />
                <p className="font-medium">Không tìm thấy quyền phù hợp</p>
                <p className="text-sm text-muted-foreground">Thử đổi từ khóa hoặc chọn nhóm khác.</p>
              </div>
            ) : viewMode === 'flat' ? (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {visibleKeys.map(key => (
                  <li key={key} className="min-w-0 space-y-0.5 px-3 py-2.5">
                    <p className="break-words text-sm font-medium">{getPermissionLabel(key, language)}</p>
                    <code className="block break-all text-xs text-muted-foreground">{key}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-2">
                {visibleGroups.map((group, index) => {
                  const Icon = group.icon
                  const isOpen = expanded[group.id] ?? (Boolean(term) || index === 0)
                  const groupId = id + '-' + group.id
                  return (
                    <div key={group.id} className="overflow-hidden rounded-xl border border-border">
                      <h3>
                        <button type="button" aria-expanded={isOpen} aria-controls={groupId}
                          onClick={() => setExpanded(previous => ({ ...previous, [group.id]: !isOpen }))}
                          className="flex min-h-12 w-full min-w-0 items-center gap-2.5 px-3 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg border', group.bgLight, group.color)}>
                            <Icon size={16} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 break-words text-sm font-semibold">{group.name}</span>
                          <Badge variant="outline" className="shrink-0 tabular-nums">{group.keys.length}</Badge>
                          <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-muted-foreground', isOpen && 'rotate-180')} />
                        </button>
                      </h3>
                      <div id={groupId} hidden={!isOpen} className="border-t border-border bg-muted/20 p-3">
                        <ul className="flex flex-wrap gap-1.5">
                          {group.keys.map(key => (
                            <li key={key} className="max-w-full rounded-md border border-border bg-card px-2 py-1 text-xs [overflow-wrap:anywhere]" title={key}>
                              {getPermissionLabel(key, language)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
