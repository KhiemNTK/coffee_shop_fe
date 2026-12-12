import { z } from 'zod'
import { apiGet, apiMutate } from '@/shared/api/client'
import { apiIdempotentMutate } from '@/shared/api/idempotency'
import { paginatedResponseSchema } from '@/shared/api/types'
import { moneySchema } from '@/shared/api/money'
import { selectedOptionsSchema } from '@/shared/api/order-options'

export const printingKeys = {
  devices: (employeeId: string) => ['private', employeeId, 'printing', 'devices'] as const,
  jobs: (employeeId: string) => ['private', employeeId, 'printing', 'jobs'] as const,
}

export const PrintDeviceTypeSchema = z.enum(['RECEIPT', 'KITCHEN'])
export type PrintDeviceType = z.infer<typeof PrintDeviceTypeSchema>

export const PrintDeviceStatusSchema = z.enum(['READY', 'ERROR', 'PAUSED'])
export type PrintDeviceStatus = z.infer<typeof PrintDeviceStatusSchema>

export const PrintJobTypeSchema = z.enum(['RECEIPT', 'KITCHEN_TICKET', 'PRECHECK'])
export type PrintJobType = z.infer<typeof PrintJobTypeSchema>

export const PrintJobStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'REQUIRES_REVIEW',
  'PRINTED',
  'FAILED',
  'CANCELLED',
])
export type PrintJobStatus = z.infer<typeof PrintJobStatusSchema>

export const PrintDeviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: PrintDeviceTypeSchema,
  paperSize: z.string(),
  isActive: z.boolean(),
  isDefault: z.boolean(),
  status: PrintDeviceStatusSchema,
  isOnline: z.boolean().optional().default(false),
  lastSeenAt: z.string().nullable().optional(),
  lastError: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type PrintDevice = z.infer<typeof PrintDeviceSchema>

export const PrintJobSchema = z.object({
  id: z.string(),
  type: PrintJobTypeSchema,
  status: PrintJobStatusSchema,
  copies: z.number(),
  attempts: z.number(),
  maxAttempts: z.number(),
  availableAt: z.string().nullable().optional(),
  leaseExpiresAt: z.string().nullable().optional(),
  printedAt: z.string().nullable().optional(),
  failedAt: z.string().nullable().optional(),
  lastError: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deviceId: z.string().nullable().optional(),
  device: z
    .object({
      id: z.string(),
      name: z.string(),
      type: PrintDeviceTypeSchema,
    })
    .nullable()
    .optional(),
  requestedById: z.string().nullable().optional(),
  requestedBy: z
    .object({
      id: z.string(),
      fullName: z.string(),
    })
    .nullable()
    .optional(),
  invoiceId: z.string().nullable().optional(),
  orderSessionId: z.string().nullable().optional(),
  kitchenTicketId: z.string().nullable().optional(),
  reprintOfId: z.string().nullable().optional(),
})
export type PrintJob = z.infer<typeof PrintJobSchema>

export const PrintDevicesResponseSchema =
  paginatedResponseSchema(PrintDeviceSchema)
export type PrintDevicesResponse = z.infer<typeof PrintDevicesResponseSchema>

export const PrintJobsResponseSchema = paginatedResponseSchema(PrintJobSchema)
export type PrintJobsResponse = z.infer<typeof PrintJobsResponseSchema>

export const CreateDeviceResponseSchema = z.object({
  device: PrintDeviceSchema,
  apiKey: z.string(),
})
export type CreateDeviceResponse = z.infer<typeof CreateDeviceResponseSchema>

export const RotateKeyResponseSchema = z.object({
  printDeviceId: z.string(),
  apiKey: z.string(),
})
export type RotateKeyResponse = z.infer<typeof RotateKeyResponseSchema>

export const DeleteResponseSchema = z.object({
  success: z.boolean(),
})

export interface CreatePrintDeviceDto {
  name: string
  type: PrintDeviceType
  paperSize: string
  isDefault?: boolean
}

export interface UpdatePrintDeviceDto {
  name?: string
  type?: PrintDeviceType
  paperSize?: string
  isDefault?: boolean
  isActive?: boolean
  status?: PrintDeviceStatus
}

export interface GetPrintDevicesParams {
  keyword?: string
  page?: number
  itemPerPage?: number
  type?: PrintDeviceType
  isActive?: boolean
}

export interface GetPrintJobsParams {
  page?: number
  itemPerPage?: number
  type?: PrintJobType
  status?: PrintJobStatus
  deviceId?: string
  invoiceId?: string
  orderSessionId?: string
}

export interface RetryPrintJobDto {
  deviceId?: string | null
}

export interface ResolvePrintJobDto {
  outcome: 'PRINTED' | 'NOT_PRINTED'
  reason: string
  expectedUpdatedAt: string
}

export interface ReprintReceiptDto {
  reason: string
  previewVersion?: string
  copies?: number
  deviceId?: string
  idempotencyKey?: string
}

export interface CreatePrecheckDto {
  orderSessionId: string
  orderItemIds?: string[]
  promotionId?: string | null
  copies?: number
  idempotencyKey?: string
  previewVersion?: string
}

const receiptPayloadSchema = z.object({
  invoiceNumber: z.string().optional(),
  paymentMethod: z.string().optional(),
  createdAt: z.string(),
  tableName: z.string().nullable(),
  cashierName: z.string(),
  subTotal: moneySchema,
  discountAmount: moneySchema,
  taxAmount: moneySchema,
  totalAmount: moneySchema,
  amountTendered: moneySchema.nullish(),
  changeAmount: moneySchema.nullish(),
  items: z.array(z.object({
    orderItemId: z.string(),
    name: z.string(),
    quantity: z.number(),
    lineTotal: moneySchema,
    selectedOptions: selectedOptionsSchema,
  })),
})

export type ReceiptPreviewPayload = z.infer<typeof receiptPayloadSchema>

const precheckPreviewSchema = z.object({
  payload: receiptPayloadSchema,
  version: z.string(),
})

const receiptPreviewSchema = precheckPreviewSchema.extend({
  canPrintOriginal: z.boolean(),
  latestStatus: PrintJobStatusSchema.nullable(),
})

export const printingApi = {
  previewPrecheck: (
    { orderSessionId, orderItemIds, promotionId }: CreatePrecheckDto,
    signal?: AbortSignal,
  ) => apiMutate('/printing/prechecks/preview', 'POST', precheckPreviewSchema, {
    orderSessionId, orderItemIds, promotionId: promotionId ?? null,
  }, signal),

  createPrecheck: (dto: CreatePrecheckDto): Promise<PrintJob> =>
    apiIdempotentMutate('/printing/prechecks', PrintJobSchema, { promotionId: null, copies: 1, ...dto }),

  getDevices: (
    params?: GetPrintDevicesParams,
    signal?: AbortSignal,
  ): Promise<PrintDevicesResponse> => {
    const qs = new URLSearchParams()
    if (params?.keyword?.trim()) qs.set('keyword', params.keyword.trim())
    if (params?.page) qs.set('page', String(params.page))
    if (params?.itemPerPage) qs.set('itemPerPage', String(params.itemPerPage))
    if (params?.type) qs.set('type', params.type)
    if (params?.isActive !== undefined)
      qs.set('isActive', String(params.isActive))
    const query = qs.toString()
    return apiGet(
      `/printing/devices${query ? `?${query}` : ''}`,
      PrintDevicesResponseSchema,
      signal,
      true,
    )
  },

  getActiveDevices: async (signal?: AbortSignal): Promise<PrintDevice[]> => {
    const first = await printingApi.getDevices(
      { page: 1, itemPerPage: 100, isActive: true },
      signal,
    )
    const devices = [...first.list]
    for (let page = 2; page <= first.totalPages; page++) {
      const next = await printingApi.getDevices(
        { page, itemPerPage: 100, isActive: true },
        signal,
      )
      devices.push(...next.list)
    }
    return devices
  },

  getDevice: (id: string, signal?: AbortSignal): Promise<PrintDevice> =>
    apiGet(`/printing/devices/${id}`, PrintDeviceSchema, signal, true),

  createDevice: (dto: CreatePrintDeviceDto): Promise<CreateDeviceResponse> =>
    apiMutate('/printing/devices', 'POST', CreateDeviceResponseSchema, dto),

  updateDevice: (id: string, dto: UpdatePrintDeviceDto): Promise<PrintDevice> =>
    apiMutate(`/printing/devices/${id}`, 'PATCH', PrintDeviceSchema, dto),

  deleteDevice: (id: string): Promise<{ success: boolean }> =>
    apiMutate(`/printing/devices/${id}`, 'DELETE', DeleteResponseSchema),

  rotateKey: (id: string): Promise<RotateKeyResponse> =>
    apiMutate(
      `/printing/devices/${id}/rotate-key`,
      'POST',
      RotateKeyResponseSchema,
      {},
    ),

  getJobs: (
    params?: GetPrintJobsParams,
    signal?: AbortSignal,
  ): Promise<PrintJobsResponse> => {
    const qs = new URLSearchParams()
    if (params?.page) qs.set('page', String(params.page))
    if (params?.itemPerPage) qs.set('itemPerPage', String(params.itemPerPage))
    if (params?.type) qs.set('type', params.type)
    if (params?.status) qs.set('status', params.status)
    if (params?.deviceId) qs.set('deviceId', params.deviceId)
    if (params?.invoiceId) qs.set('invoiceId', params.invoiceId)
    if (params?.orderSessionId) qs.set('orderSessionId', params.orderSessionId)
    const query = qs.toString()
    return apiGet(
      `/printing/jobs${query ? `?${query}` : ''}`,
      PrintJobsResponseSchema,
      signal,
      true,
    )
  },

  getJob: (id: string, signal?: AbortSignal): Promise<PrintJob> =>
    apiGet(`/printing/jobs/${id}`, PrintJobSchema, signal, true),

  retryJob: (id: string, dto: RetryPrintJobDto): Promise<PrintJob> =>
    apiMutate(`/printing/jobs/${id}/retry`, 'POST', PrintJobSchema, dto),

  resolveJob: (id: string, dto: ResolvePrintJobDto): Promise<PrintJob> =>
    apiMutate(`/printing/jobs/${id}/resolve`, 'POST', PrintJobSchema, dto),

  previewReceipt: (id: string, signal?: AbortSignal) =>
    apiGet(`/printing/invoices/${id}/preview`, receiptPreviewSchema, signal, true),

  printReceipt: (id: string, previewVersion: string) =>
    apiMutate(`/printing/invoices/${id}/print`, 'POST', PrintJobSchema, { previewVersion }),

  reprintReceipt: (
    invoiceId: string,
    dto: ReprintReceiptDto,
  ): Promise<PrintJob> =>
    apiIdempotentMutate(
      `/printing/invoices/${invoiceId}/reprint`,
      PrintJobSchema,
      { ...dto },
    ),
}
