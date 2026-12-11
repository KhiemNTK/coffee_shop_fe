import { z } from 'zod'
import { apiGet, apiMutate } from '../../shared/api/client'
import { itemSchema } from '../menu/menu.api'

const recommendationItemSchema = itemSchema.extend({
  menuItemId: z.uuid(),
  reason: z.object({
    type: z.literal('CO_PURCHASE'),
    itemName: z.string(),
  }).nullable().optional(),
})
  .refine(item => item.id === item.menuItemId, 'Recommendation item identity mismatch')
  .transform(({ menuItemId: _menuItemId, ...item }) => item)

export type RecommendationItem = z.infer<typeof recommendationItemSchema>

export const posRecommendationsResponseSchema = z.object({
  recommendations: z.array(recommendationItemSchema).max(3),
})

const onlineRecommendationsSchema = posRecommendationsResponseSchema.extend({
  variant: z.enum(['CONTROL', 'TREATMENT']),
  source: z.enum(['GEMINI', 'MARKET_BASKET']).default('MARKET_BASKET'),
}).refine(result => result.variant !== 'CONTROL' || result.recommendations.length === 0)

export function getOnlineRecommendations(clientRequestId: string, menuItemIds: string[], signal?: AbortSignal) {
  return apiMutate('/recommendations/online', 'POST', onlineRecommendationsSchema,
    { clientRequestId, menuItemIds }, signal, false)
}

export async function getPosRecommendations(
  sessionId: string,
  signal?: AbortSignal,
): Promise<RecommendationItem[]> {
  const result = await apiGet(
    `/recommendations/pos/${sessionId}`,
    posRecommendationsResponseSchema,
    signal ?? new AbortController().signal,
    true,
  )
  return result.recommendations
}
