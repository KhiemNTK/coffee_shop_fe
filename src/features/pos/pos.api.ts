import { moneySchema } from '@/shared/api/money'
import { z } from 'zod'
import { apiGet, apiMutate } from '../../shared/api/client'
import { apiIdempotentMutate } from '../../shared/api/idempotency'
import { itemSchema } from '../menu/menu.api'
import { selectedOptionsSchema } from '../../shared/api/order-options'
import { originalRemakeSchema, replacementRemakeSchema } from '../../shared/api/order-remakes'

export const diningTableSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(['EMPTY', 'OCCUPIED', 'RESERVED']),
  orderSessions: z.array(z.object({
    id: z.uuid(),
    sessionStatus: z.string(),
    mergeBlocked: z.boolean().optional(),
  })).default([]),
})

export const activeSessionSchema = z.object({
  id: z.uuid(),
  sessionStatus: z.enum(['ACTIVE', 'COMPLETED', 'CANCELLED']),
  guestCount: z.number().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  table: z
    .object({
      id: z.uuid(),
      name: z.string(),
      status: z.string(),
    })
    .nullable(),
  employee: z
    .object({
      id: z.uuid(),
      fullName: z.string(),
    })
    .nullable(),
  _count: z.object({
    orderItems: z.number().int(),
  }),
})

export const sessionItemSchema = z.object({
  id: z.uuid(),
  quantity: z.number().int().positive(),
  priceAtTime: moneySchema,
  note: z.string().nullable().optional(),
  selectedOptions: selectedOptionsSchema,
  serveStatus: z.enum(['PENDING', 'COOKING', 'READY', 'SERVED', 'CANCELLED']),
  isPaid: z.boolean(),
  invoiceId: z.string().nullable().optional(),
  invoice: z.object({
    invoiceNumber: z.string(),
    paymentStatus: z.string(),
    paymentAttempts: z.array(z.object({ provider: z.enum(['VNPAY', 'MOMO', 'PAYOS']) })),
  }).nullish(),
  originalRemake: originalRemakeSchema.nullish(),
  replacementRemake: replacementRemakeSchema.nullish(),
  menuItem: z.object({
    id: z.uuid(),
    name: z.string(),
    price: moneySchema,
  }),
})

export const sessionDetailSchema = z.object({
  id: z.uuid(),
  onlineOrderRequest: z.object({ id: z.string() }).nullable().optional(),
  sessionStatus: z.enum(['ACTIVE', 'COMPLETED', 'CANCELLED']),
  guestCount: z.number().nullable().optional(),
  createdAt: z.string(),
  table: z
    .object({
      id: z.uuid(),
      name: z.string(),
      status: z.string(),
    })
    .nullable(),
  employee: z.object({
    id: z.uuid(),
    fullName: z.string(),
  }),
  orderItems: z.array(sessionItemSchema),
})

export const invoiceSchema = z.object({
  id: z.uuid(),
  invoiceNumber: z.string(),
  subTotal: moneySchema,
  discountAmount: moneySchema,
  totalAmount: moneySchema,
  amountTendered: moneySchema.nullable().optional(),
  changeAmount: moneySchema.nullable().optional(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
})

export type DiningTable = z.infer<typeof diningTableSchema>
export type ActiveSession = z.infer<typeof activeSessionSchema>
export type SessionDetail = z.infer<typeof sessionDetailSchema>
export type SessionItem = z.infer<typeof sessionItemSchema>
export type Invoice = z.infer<typeof invoiceSchema>

export async function getDiningTables(signal: AbortSignal): Promise<DiningTable[]> {
  return apiGet('/dining-tables', z.array(diningTableSchema), signal, true)
}

export async function getActiveSessions(signal: AbortSignal): Promise<ActiveSession[]> {
  return apiGet('/orders/sessions', z.array(activeSessionSchema), signal, true)
}

export async function getSessionDetail(id: string, signal: AbortSignal): Promise<SessionDetail> {
  return apiGet(`/orders/sessions/${id}`, sessionDetailSchema, signal, true)
}

export async function openOrderSession(
  tableId: string | null,
  guestCount?: number,
  idempotencyKey: string = crypto.randomUUID(),
): Promise<SessionDetail> {
  return apiIdempotentMutate('/orders/sessions', sessionDetailSchema, {
    idempotencyKey,
    tableId: tableId ?? null,
    guestCount: guestCount && guestCount > 0 ? guestCount : undefined,
  })
}

export const openSessionPayloadSchema = z.object({
  tableId: z.uuid().nullable(),
  guestCount: z.number().int().positive().optional(),
}).strict()
export type OpenSessionPayload = z.infer<typeof openSessionPayloadSchema>

export const orderItemPayloadSchema = z.object({
  menuItemId: z.uuid(),
  quantity: z.number().int().positive(),
  note: z.string().max(255).optional(),
  optionIds: z
    .array(z.uuid())
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
})
export const orderItemBatchSchema = z.array(orderItemPayloadSchema).min(1).max(100)
export type AddOrderItemPayload = z.infer<typeof orderItemPayloadSchema>
export const draftItemsSchema = z
  .array(
    z.object({
      id: z.string(),
      menuItem: itemSchema,
      quantity: z.number().int().positive(),
      note: z.string(),
      selectedOptionIds: z.array(z.uuid()),
      calculatedPrice: moneySchema,
    })
  )
  .max(100)

export function splitSession(payload: {
  sourceOrderSessionId: string
  destinationTableId: string
  itemsToMove: {
    orderItemId: string
    quantityToMove: number
    expectedOriginalQuantity: number
  }[]
}) {
  return apiMutate(
    '/orders/sessions/split',
    'POST',
    z.object({ success: z.boolean(), message: z.string() }),
    payload
  )
}

export async function addOrderItems(
  sessionId: string,
  items: AddOrderItemPayload[],
  idempotencyKey?: string
): Promise<SessionDetail> {
  return apiIdempotentMutate(`/orders/sessions/${sessionId}/items`, sessionDetailSchema, {
    items,
    idempotencyKey,
  })
}

export async function cancelOrderItem(itemId: string, reason?: string): Promise<unknown> {
  return apiMutate(`/orders/items/${itemId}/cancel`, 'PATCH', z.any(), {
    reason: reason?.trim() || undefined,
  })
}

export async function transferTable(
  fromTableId: string,
  toTableId: string,
  sourceOrderSessionId: string
): Promise<unknown> {
  return apiMutate('/orders/sessions/transfer-table', 'POST', z.any(), {
    fromTableId,
    toTableId,
    sourceOrderSessionId,
  })
}

export const checkoutInputSchema = z.object({
  orderSessionId: z.string(),
  orderItemIds: z.array(z.string()).optional(),
  promotionId: z.string().nullable().optional(),
  paymentMethod: z.enum(['CASH', 'CARD']).optional(),
  amountTendered: moneySchema.optional(),
  closeSessionAfterPayment: z.boolean().optional(),
  idempotencyKey: z.uuid().optional(),
  quoteFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  expectedTotal: moneySchema.optional(),
})

export type CheckoutInput = z.infer<typeof checkoutInputSchema>

export async function checkoutInvoice(input: CheckoutInput): Promise<Invoice> {
  return apiIdempotentMutate('/invoices/checkout', invoiceSchema, {
    orderSessionId: input.orderSessionId,
    orderItemIds: input.orderItemIds,
    promotionId: input.promotionId,
    paymentMethod: input.paymentMethod ?? 'CASH',
    amountTendered: input.amountTendered?.trim() || undefined,
    closeSessionAfterPayment: input.closeSessionAfterPayment ?? true,
    idempotencyKey: input.idempotencyKey,
    quoteFingerprint: input.quoteFingerprint,
    expectedTotal: input.expectedTotal,
  })
}

export function quoteInvoice(
  input: Pick<CheckoutInput, 'orderSessionId' | 'orderItemIds' | 'promotionId'>
) {
  return apiMutate(
    '/invoices/quote',
    'POST',
    z.object({
      orderItemIds: z.array(z.string()),
      subTotal: moneySchema,
      discountAmount: moneySchema,
      taxAmount: moneySchema,
      totalAmount: moneySchema,
      quoteFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    }),
    input
  )
}

export function cancelSession(id: string, reason: string) {
  return apiMutate(`/orders/sessions/${id}`, 'DELETE', z.unknown(), { reason: reason.trim() })
}

export function completeSession(id: string) {
  return apiMutate(
    `/orders/sessions/${id}/complete`,
    'POST',
    z.object({ success: z.boolean(), message: z.string() })
  )
}

export function getHandoffQueue(page: number, signal?: AbortSignal) {
  return apiGet(
    `/orders/takeaway/handoff?page=${page}&itemPerPage=20`,
    z.object({
      list: z.array(
        z.object({
          id: z.string(),
          quantity: z.number(),
          readyAt: z.string().nullable(),
          orderSessionId: z.string(),
          menuItem: z.object({ name: z.string() }),
          ticketNumber: z.string().nullable(),
          replacementRemake: replacementRemakeSchema.nullish(),
        })
      ),
      totalPages: z.number(),
      totalItems: z.number(),
      currentPage: z.number(),
    }),
    signal,
    true
  )
}

export function handoffItem(id: string) {
  return apiMutate(`/orders/items/${id}/handoff`, 'POST', z.unknown())
}
