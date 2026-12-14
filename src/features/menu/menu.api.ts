import { moneySchema } from '@/shared/api/money'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { apiGet } from '../../shared/api/client'

const categorySchema = z.object({ id: z.uuid(), name: z.string() })
export const menuImageUrlSchema = z.url().max(2048).refine(value => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
})
export const itemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  price: moneySchema,
  description: z.string().max(1000).nullish(),
  imageUrl: menuImageUrlSchema.nullish(),
  category: categorySchema,
  optionGroups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      minSelected: z.number().int().nonnegative(),
      maxSelected: z.number().int().nonnegative(),
      options: z.array(
        z.object({ id: z.uuid(), name: z.string(), priceDelta: moneySchema }),
      ),
    }),
  ),
})
const pageSchema = z.object({
  list: z.array(itemSchema),
  totalPages: z.number().int().nonnegative(),
  totalItems: z.number().int().nonnegative(),
  currentPage: z.number().int().positive(),
})

export type MenuItem = z.infer<typeof itemSchema>
export type MenuFilters = {
  keyword: string
  categoryId: string
  page: number
  sortBy?: 'name' | 'price'
  sortOrder?: 'asc' | 'desc'
}

export function getPublicStore(signal: AbortSignal) {
  return apiGet('/menu/public/store', z.object({ name: z.string().max(120).nullable(), address: z.string().max(255).nullable(), phone: z.string().max(24).nullable() }), signal)
}

export function getCategories(signal: AbortSignal) {
  return apiGet('/menu/public/categories', z.array(categorySchema), signal)
}

export function getMenu(filters: MenuFilters, signal: AbortSignal) {
  const params = new URLSearchParams({
    page: String(filters.page),
    itemPerPage: '12',
  })
  if (filters.keyword) params.set('keyword', filters.keyword)
  if (filters.categoryId) params.set('categoryId', filters.categoryId)
  if (filters.sortBy) params.set('sortBy', filters.sortBy)
  if (filters.sortOrder) params.set('sortOrder', filters.sortOrder)
  return apiGet(`/menu/public/items?${params}`, pageSchema, signal)
}

export function usePublicMenuSelection(itemIds: string[]) {
  const ids = [...new Set(itemIds)].sort()

  return useQuery({
    queryKey: ['public-menu', 'selection', ids],
    enabled: ids.length > 0,
    queryFn: async ({ signal }) => {
      const items: MenuItem[] = []
      for (let start = 0; start < ids.length; start += 100) {
        const batch = ids.slice(start, start + 100)
        const params = new URLSearchParams({
          page: '1',
          ids: batch.join(','),
          itemPerPage: String(batch.length),
        })
        const page = await apiGet(`/menu/public/items?${params}`, pageSchema, signal)
        items.push(...page.list.filter((item) => batch.includes(item.id)))
      }
      return items
    },
  })
}

export function useCurrentPublicMenuItem(initialItem: MenuItem) {
  const { data } = usePublicMenuSelection([initialItem.id])
  const item = data?.find((entry) => entry.id === initialItem.id)
  return { item: item ?? initialItem, unavailable: data !== undefined && !item }
}
