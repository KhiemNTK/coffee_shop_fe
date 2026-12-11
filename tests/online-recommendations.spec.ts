import { expect, test, type Page } from '@playwright/test'
import { envelope, onlineAvailability } from './helpers.js'

const category = { id: '50000000-0000-4000-8000-000000000001', name: 'Coffee' }
const anchor = {
  id: '50000000-0000-4000-8000-000000000002',
  name: 'Coffee fixture',
  price: '35000.10',
  category,
  optionGroups: [],
}
const candidate = {
  id: '50000000-0000-4000-8000-000000000003',
  name: 'Cake fixture',
  price: '12000.25',
  category,
  optionGroups: [
    {
      id: '50000000-0000-4000-8000-000000000004',
      name: 'Size',
      minSelected: 1,
      maxSelected: 1,
      options: [
        { id: '50000000-0000-4000-8000-000000000005', name: 'Large', priceDelta: '3000.50' },
      ],
    },
  ],
}
const created = {
  requestId: '50000000-0000-4000-8000-000000000006',
  status: 'PENDING',
  expiresAt: '2026-10-05T12:00:00.000Z',
  quotedSubtotal: '50000.85',
  items: [],
  accessToken: 'a'.repeat(64),
}

test.beforeEach(async ({ context }) => {
  await context.route('**/api/v1/customers/me', (route) =>
    route.fulfill({ status: 401, json: { message: 'Guest' } }),
  )
  await context.route(
    'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `let attempt = 0; window.turnstile = {
      render(element, options) {
        if (!['online_order', 'login'].includes(options.action)) throw new Error('Wrong CAPTCHA action');
        const id = 'fixture-' + (++attempt); options.callback(id); return id;
      }, remove() {}
    };`,
      }),
  )
})

async function openCheckout(page: Page, availability = onlineAvailability) {
  await page.route('**/api/v1/online-orders/quote', (route) => {
    const { items } = route.request().postDataJSON() as { items: { menuItemId: string; quantity: number }[] }
    const lines = items.map(line => ({ ...line, unitPrice: line.menuItemId === anchor.id ? '35000.10' : '15000.75', selectedOptions: [] }))
    const total = lines.reduce((sum, line) => sum + BigInt(line.unitPrice.replace('.', '')) * BigInt(line.quantity), 0n)
    return route.fulfill({ json: envelope({ canFulfill: true, reason: null,
      subtotal: `${total / 100n}.${String(total % 100n).padStart(2, '0')}`, items: lines,
    }) })
  })
  await page.route('**/api/v1/online-orders/availability', (route) =>
    route.fulfill({ json: envelope(availability) }),
  )
  await page.route('**/api/v1/menu/public/categories', (route) =>
    route.fulfill({ json: envelope([category]) }),
  )
  await page.route('**/api/v1/menu/public/items?*', (route) =>
    route.fulfill({
      json: envelope({
        list: [anchor],
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
      }),
    }),
  )
  await page.route('**/api/v1/online-orders/requests/status', (route) =>
    route.fulfill({
      json: envelope({
        ...created,
        isPaid: false,
        orderItems: [],
      }),
    }),
  )
  await page.goto('/order')
  await page.getByRole('button', { name: 'Chọn món', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click()
  await page.getByRole('textbox', { name: 'Tên người nhận' }).fill('Customer fixture')
  await page.getByRole('textbox', { name: 'Số điện thoại' }).fill('0901234567')
}

test('online offer options, exact price and checkout share one request identity', async ({
  page,
}, info) => {
  const offers: Record<string, unknown>[] = []
  const orders: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', (route) => {
    offers.push(route.request().postDataJSON())
    return route.fulfill({
      json: envelope({
        variant: 'TREATMENT',
        recommendations: [{ ...candidate, menuItemId: candidate.id }],
      }),
    })
  })
  await page.route('**/api/v1/online-orders/requests', (route) => {
    orders.push(route.request().postDataJSON())
    return route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm Cake fixture', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Large', exact: false })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click()
  await expect(page.getByText('50.000,85', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const submitBox = await page
    .getByRole('button', { name: 'Gửi đơn mang đi', exact: true })
    .boundingBox()
  expect(submitBox).not.toBeNull()
  expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  await page.screenshot({ path: info.outputPath('online-recommendation-checkout.png') })
  const quotedRequest = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/online-orders/quote'))
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect.poll(() => orders.length).toBe(1)
  expect((await quotedRequest).postDataJSON().items).toEqual(orders[0]!.items)
  expect(offers).toHaveLength(1)
  expect(orders[0]!.clientRequestId).toBe(offers[0]!.clientRequestId)
  expect(offers[0]!.menuItemIds).toEqual([anchor.id])
  expect(orders[0]!.maxSubtotal).toBe('50000.85')
  expect(orders[0]!.items).toEqual([
    { menuItemId: anchor.id, quantity: 1 },
    {
      menuItemId: candidate.id,
      quantity: 1,
      optionIds: [candidate.optionGroups[0]!.options[0]!.id],
    },
  ])
})

test('checkout accepts a formatted phone and uses readable dark colors and touch controls', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('coffee_theme', 'dark'))
  const orders: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', route => route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }))
  await page.route('**/api/v1/online-orders/requests', route => {
    orders.push(route.request().postDataJSON())
    return route.fulfill({ json: envelope({ ...created, quotedSubtotal: anchor.price }) })
  })
  await openCheckout(page)
  await page.getByRole('textbox', { name: 'Số điện thoại' }).fill('+84 (973) 336-850')
  await expect(page.getByRole('textbox', { name: 'Số điện thoại' })).toHaveCSS('color', 'rgb(250, 250, 250)')
  await expect(page.getByRole('textbox', { name: 'Số điện thoại' })).toHaveCSS('background-color', 'rgb(24, 24, 27)')
  const title = page.getByRole('heading', { name: anchor.name, exact: true, level: 4 })
  await expect(title).toHaveCSS('color', 'rgb(250, 250, 250)')
  expect(await title.evaluate(element => getComputedStyle(element.closest('.bg-muted')!).backgroundColor)).toBe('rgb(24, 24, 27)')
  const quantityButton = page.getByRole('button', { name: `Tăng số lượng ${anchor.name}`, exact: true })
  const box = await quantityButton.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('checkout-dark-touch.png'), fullPage: true })
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect.poll(() => orders.length).toBe(1)
  expect(orders[0]!.phoneNumber).toBe('+84973336850')
})

test('online offers refresh availability without changing the basket assignment', async ({ page }) => {
  const offers: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', route => {
    offers.push(route.request().postDataJSON())
    return route.fulfill({ json: envelope({ variant: 'TREATMENT', recommendations: offers.length === 1 ? [{ ...candidate, menuItemId: candidate.id }] : [] }) })
  })
  await page.clock.install()
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toBeVisible()
  await page.clock.runFor(31_000)
  await expect.poll(() => offers.length).toBe(2)
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toHaveCount(0)
  expect(offers[1]).toEqual(offers[0])
})

test('a failed background offer hides stale suggestions and stops automatic polling', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/recommendations/online', route => {
    calls++
    return calls === 1
      ? route.fulfill({ json: envelope({ variant: 'TREATMENT', recommendations: [{ ...candidate, menuItemId: candidate.id }] }) })
      : route.fulfill({ status: 503, json: {} })
  })
  await page.clock.install()
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toBeVisible()
  await page.clock.runFor(31_000)
  await expect(page.getByRole('status').filter({ hasText: 'Gợi ý tạm thời' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toHaveCount(0)
  await page.clock.runFor(61_000)
  expect(calls).toBe(2)
})

test('control checkout gets no offer and sends the same assignment key', async ({ page }) => {
  let assignment: Record<string, unknown> | undefined
  let order: Record<string, unknown> | undefined
  await page.route('**/api/v1/recommendations/online', (route) => {
    assignment = route.request().postDataJSON()
    return route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) })
  })
  await page.route('**/api/v1/online-orders/requests', (route) => {
    order = route.request().postDataJSON()
    return route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Xem lại đơn', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Gọi kèm', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect.poll(() => order?.clientRequestId).toBe(assignment!.clientRequestId)
})

test('the control group does not poll a permanently empty offer', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/recommendations/online', route => {
    calls++
    return route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) })
  })
  await page.clock.install()
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect.poll(() => calls).toBe(1)
  await page.clock.runFor(91_000)
  expect(calls).toBe(1)
})

test('an uncertain submitted checkout stops refreshing its treatment offers', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/recommendations/online', route => {
    calls++
    return route.fulfill({ json: envelope({ variant: 'TREATMENT', recommendations: [{ ...candidate, menuItemId: candidate.id }] }) })
  })
  await page.route('**/api/v1/online-orders/requests', route => route.abort())
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Thêm Cake fixture', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.clock.install()
  await page.clock.runFor(91_000)
  expect(calls).toBe(1)
})

test('offer failure does not block ordering or trigger automatic retries', async ({ page }) => {
  let offers = 0
  let orders = 0
  await page.route('**/api/v1/recommendations/online', (route) => {
    offers++
    return route.fulfill({ status: 503, json: { message: 'Unavailable' } })
  })
  await page.route('**/api/v1/online-orders/requests', (route) => {
    orders++
    return route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Gợi ý tạm thời' })).toBeVisible()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect.poll(() => orders).toBe(1)
  expect(offers).toBe(1)
})

test('a slow offer does not delay review or submission', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let assignment: Record<string, unknown> | undefined
  let order: Record<string, unknown> | undefined
  await page.route('**/api/v1/recommendations/online', async route => {
    assignment = route.request().postDataJSON()
    await pending
    await route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }).catch(() => {})
  })
  await page.route('**/api/v1/online-orders/requests', route => {
    order = route.request().postDataJSON()
    return route.fulfill({ json: envelope(created) })
  })
  try {
    await openCheckout(page)
    await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Xem lại đơn', exact: true })).toBeVisible()
    await expect.poll(() => assignment?.clientRequestId).toBeTruthy()
    await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
    await expect.poll(() => order?.clientRequestId).toBe(assignment!.clientRequestId)
  } finally {
    release()
  }
})

test('a rejected order does not automatically retry a failed offer', async ({ page }) => {
  let offers = 0
  await page.route('**/api/v1/recommendations/online', route => {
    offers++
    return route.fulfill({ status: 503, json: {} })
  })
  await page.route('**/api/v1/online-orders/requests', route =>
    route.fulfill({ status: 409, json: { message: 'Rejected fixture' } }))
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Gợi ý tạm thời' })).toBeVisible()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Rejected fixture')
  await expect(page.getByRole('button', { name: 'Xem lại đơn', exact: true })).toBeEnabled()
  expect(offers).toBe(1)
})

test('uncertain response freezes checkout and recovers the identical saved request', async ({
  page,
}) => {
  const orders: Record<string, unknown>[] = []
  let offers = 0
  const recoveries: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', (route) => {
    offers++
    return route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) })
  })
  await page.route('**/api/v1/online-orders/requests', (route) => {
    orders.push(route.request().postDataJSON())
    return route.fulfill({
      json: envelope(orders.length === 1 ? { ...created, status: 'INVALID' } : created),
    })
  })
  await page.route('**/api/v1/online-orders/requests/recover', route => {
    recoveries.push(route.request().postDataJSON())
    return route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Phản hồi không hợp lệ')
  await expect(page.getByRole('textbox', { name: 'Tên người nhận' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Chỉnh sửa đơn', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Đóng giỏ hàng', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.route('**/api/v1/online-orders/quote', () => { throw new Error('An uncertain retry must not re-quote') })
  await page.getByRole('button', { name: 'Kiểm tra lại đơn đã gửi', exact: true }).click()
  await expect.poll(() => recoveries.length).toBe(1)
  expect({ ...recoveries[0], turnstileToken: orders[0]!.turnstileToken }).toEqual(orders[0])
  expect(recoveries[0]!.turnstileToken).toBeUndefined()
  expect(orders).toHaveLength(1)
  expect(offers).toBe(1)
})

test('final basket quote blocks an out-of-stock order before a write', async ({ page }) => {
  let orders = 0
  let soldOut = false
  await page.route('**/api/v1/recommendations/online', route => route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }))
  await page.route('**/api/v1/online-orders/requests', route => { orders++; return route.fulfill({ json: envelope(created) }) })
  await openCheckout(page)
  await page.route('**/api/v1/online-orders/quote', route => route.fulfill({ json: envelope({
    canFulfill: !soldOut, reason: soldOut ? 'INVENTORY_INSUFFICIENT_STOCK' : null, subtotal: '35000.10',
    items: [{
      menuItemId: anchor.id, quantity: 1, unitPrice: '35000.10', selectedOptions: [],
      ...(soldOut ? { maxQuantity: 0 } : {}),
    }],
  }) }))
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true })).toBeEnabled()
  soldOut = true
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('alert')).toContainText('Giỏ hàng cần cập nhật')
  await expect(drawer.getByText('Món này tạm hết', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Gửi đơn mang đi', exact: true })).toHaveCount(0)
  await drawer.getByRole('button', { name: 'Cập nhật giỏ hàng', exact: true }).click()
  await expect(drawer.getByRole('textbox', { name: 'Tên người nhận' })).toHaveValue('Customer fixture')
  await expect(drawer.getByRole('textbox', { name: 'Số điện thoại' })).toHaveValue('0901234567')
  await expect(drawer.getByRole('button', { name: 'Bỏ món này', exact: true })).toBeEnabled()
  expect(orders).toBe(0)
})

test('a checkout stock conflict offers a basket recheck without exposing inventory messages', async ({ page }) => {
  let orders = 0
  await page.route('**/api/v1/recommendations/online', route =>
    route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }),
  )
  await page.route('**/api/v1/online-orders/requests', route => {
    orders++
    return orders === 1
      ? route.fulfill({ status: 409, json: { code: 'INVENTORY_INSUFFICIENT_STOCK', message: 'Internal inventory fixture' } })
      : route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  const drawer = page.getByRole('dialog')
  const submit = drawer.getByRole('button', { name: 'Gửi đơn mang đi', exact: true })
  await submit.click()
  await expect(drawer.getByRole('alert')).toHaveText(/Giỏ hàng cần cập nhật/)
  await expect(drawer.getByText('Món này tạm hết', { exact: true })).toHaveCount(0)
  await expect(drawer.getByText('Internal inventory fixture')).toHaveCount(0)
  await expect(submit).toHaveCount(0)
  await drawer.getByRole('button', { name: 'Kiểm tra lại giỏ', exact: true }).click()
  await expect(submit).toBeEnabled()
  expect(orders).toBe(1)
  await submit.click()
  await expect.poll(() => orders).toBe(2)
})

test('a changed quote updates line prices and needs explicit confirmation before ordering', async ({ page }) => {
  const orders: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', route => route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }))
  await page.route('**/api/v1/online-orders/requests', route => { orders.push(route.request().postDataJSON()); return route.fulfill({ json: envelope(created) }) })
  await openCheckout(page)
  await page.route('**/api/v1/online-orders/quote', route => route.fulfill({ json: envelope({
    canFulfill: true, reason: null, subtotal: '40000.00',
    items: [{ menuItemId: anchor.id, quantity: 1, unitPrice: '40000.00', selectedOptions: [] }],
  }) }))
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  const submit = page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true })
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('Giá món đã thay đổi')
  expect(orders).toHaveLength(0)
  await expect(page.getByRole('dialog').getByText('40.000', { exact: false }).first()).toBeVisible()
  await submit.click()
  await expect.poll(() => orders.length).toBe(1)
  expect(orders[0]?.maxSubtotal).toBe('40000.00')
})

test('basket preview coalesces quantity changes and ignores contact edits', async ({ page }, info) => {
  await openCheckout(page)
  const quotes: { items: { menuItemId: string; quantity: number }[] }[] = []
  await page.route('**/api/v1/online-orders/quote', route => {
    const body = route.request().postDataJSON()
    quotes.push(body)
    const { quantity } = body.items[0]
    return route.fulfill({ json: envelope({ canFulfill: quantity <= 2, reason: quantity > 2 ? 'INVENTORY_INSUFFICIENT_STOCK' : null, subtotal: quantity === 2 ? '70000.20' : '140000.40',
      items: [{ menuItemId: anchor.id, quantity, unitPrice: '35000.10', selectedOptions: [],
        ...(quantity > 2 ? { maxQuantity: 2 } : {}) }],
    }) })
  })
  const increase = page.getByRole('button', { name: /^Tăng số lượng/ })
  await increase.click()
  await increase.click()
  await increase.click()
  await expect(page.getByText('Hiện có thể đặt tối đa 2 phần cho món này', { exact: true })).toBeVisible()
  expect(quotes).toHaveLength(1)
  expect(quotes[0]?.items).toEqual([{ menuItemId: anchor.id, quantity: 4 }])
  await page.getByRole('textbox', { name: 'Tên người nhận' }).fill('Updated recipient')
  await page.getByRole('textbox', { name: 'Số điện thoại' }).fill('0909999999')
  // Cross the debounce boundary to prove contact edits schedule no further quote.
  await page.waitForTimeout(900)
  expect(quotes).toHaveLength(1)
  expect(JSON.stringify(quotes)).not.toContain('Updated recipient')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('basket-stock-preview.png') })
  await expect(page.getByRole('button', { name: 'Xem lại đơn', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Giảm còn 2 phần', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Xem lại đơn', exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tên người nhận' })).toHaveValue('Updated recipient')
})

test('an older basket preview cannot overwrite the current stock result', async ({ page }) => {
  await openCheckout(page)
  let release: (() => void) | undefined
  let released = false
  await page.route('**/api/v1/online-orders/quote', async route => {
    const { quantity } = route.request().postDataJSON().items[0]
    if (quantity === 2) await new Promise<void>(resolve => { release = resolve })
    await route.fulfill({ json: envelope({ canFulfill: quantity === 2,
      reason: quantity === 2 ? null : 'INVENTORY_INSUFFICIENT_STOCK', subtotal: '35000.10',
      items: [{ menuItemId: anchor.id, quantity, unitPrice: '35000.10', selectedOptions: [] }],
    }) }).catch(() => {})
    if (quantity === 2) released = true
  })
  const increase = page.getByRole('button', { name: /^Tăng số lượng/ })
  await increase.click()
  await expect.poll(() => Boolean(release)).toBe(true)
  await increase.click()
  const unavailable = page.getByText('Giỏ hàng cần cập nhật', { exact: true })
  await expect(unavailable).toBeVisible()
  release!()
  await expect.poll(() => released).toBe(true)
  await expect(unavailable).toBeVisible()
})

test('a rejected retry cannot unlock an already uncertain online checkout', async ({ page }) => {
  const bodies: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', (route) =>
    route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }),
  )
  await page.route('**/api/v1/online-orders/requests', (route) => {
    bodies.push(route.request().postDataJSON())
    return route.abort()
  })
  await page.route('**/api/v1/online-orders/requests/recover', (route) => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 2)
      return route.fulfill({ status: 403, json: { message: 'Temporarily rejected' } })
    return route.fulfill({ json: envelope(created) })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  const retry = page.getByRole('button', { name: 'Kiểm tra lại đơn đã gửi', exact: true })
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(page.getByRole('alert')).toContainText('Yêu cầu bị từ chối')
  await expect(page.getByRole('button', { name: 'Đóng giỏ hàng', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Chỉnh sửa đơn', exact: true })).toHaveCount(0)
  await retry.click()
  await expect.poll(() => bodies.length).toBe(3)
  for (const body of bodies.slice(1))
    expect({ ...body, turnstileToken: bodies[0]!.turnstileToken }).toEqual(bodies[0])
})

test('supplied public key survives reload without storing contact details', async ({ page }) => {
  const keys: string[] = []
  await page.route('**/api/v1/online-orders/requests', (route) => {
    keys.push(route.request().postDataJSON().clientRequestId)
    return keys.length === 1 ? route.abort() : route.fulfill({ json: envelope(created) })
  })
  await page.goto('/sign-in')
  const post = (supplied: boolean) =>
    page.evaluate(async (suppliedKey) => {
      const path = '/src/features/online-orders/online-orders.api.ts'
      const { createOnlineOrder } = await import(path)
      try {
        await createOnlineOrder({
          ...(suppliedKey ? { clientRequestId: '50000000-0000-4000-8000-000000000009' } : {}),
          pickupName: 'Customer fixture',
          phoneNumber: '0901234567',
          items: [{ menuItemId: '50000000-0000-4000-8000-000000000002', quantity: 1 }],
        })
        return 'success'
      } catch {
        return 'uncertain'
      }
    }, supplied)
  expect(await post(true)).toBe('uncertain')
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)))
  expect(stored).not.toContain('Customer fixture')
  expect(stored).not.toContain('0901234567')
  await page.reload()
  expect(await post(false)).toBe('success')
  expect(keys).toEqual([
    '50000000-0000-4000-8000-000000000009',
    '50000000-0000-4000-8000-000000000009',
  ])
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith('coffee-shop:pending:')),
    ),
  ).toEqual([])
})

test('returning to edit keeps recommended items and starts a new basket assignment', async ({
  page,
}) => {
  const offers: Record<string, unknown>[] = []
  await page.route('**/api/v1/recommendations/online', (route) => {
    offers.push(route.request().postDataJSON())
    return route.fulfill({
      json: envelope({
        variant: 'TREATMENT',
        recommendations: offers.length === 1 ? [{ ...candidate, menuItemId: candidate.id }] : [],
      }),
    })
  })
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm Cake fixture', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click()
  await page.getByRole('button', { name: 'Chỉnh sửa đơn', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cake fixture', exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tên người nhận' })).toHaveValue(
    'Customer fixture',
  )
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await expect.poll(() => offers.length).toBe(2)
  expect(offers[1]!.menuItemIds).toEqual([anchor.id, candidate.id])
  expect(offers[1]!.clientRequestId).not.toBe(offers[0]!.clientRequestId)
})

test('takeaway catalog exposes pages beyond the first twelve items', async ({ page }) => {
  const pages: string[] = []
  await page.route('**/api/v1/menu/public/categories', (route) =>
    route.fulfill({ json: envelope([category]) }),
  )
  await page.route('**/api/v1/menu/public/items?*', (route) => {
    const pageNumber = new URL(route.request().url()).searchParams.get('page')!
    pages.push(pageNumber)
    return route.fulfill({
      json: envelope({
        list: [pageNumber === '2' ? candidate : anchor],
        currentPage: Number(pageNumber),
        totalItems: 13,
        totalPages: 2,
      }),
    })
  })
  await page.goto('/order')
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cake fixture', exact: true })).toBeVisible()
  expect(pages).toContain('2')
  await page.getByRole('button', { name: 'Coffee', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Coffee fixture', exact: true })).toBeVisible()
  expect(pages.at(-1)).toBe('1')
})

test('tracking storage failure does not turn a successful order into a failed checkout', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'coffee_shop_takeaway_order')
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.route('**/api/v1/recommendations/online', (route) =>
    route.fulfill({ json: envelope({ variant: 'CONTROL', recommendations: [] }) }),
  )
  await page.route('**/api/v1/online-orders/requests', (route) =>
    route.fulfill({ json: envelope(created) }),
  )
  await openCheckout(page)
  await page.getByRole('button', { name: 'Xem lại đơn', exact: true }).click()
  await page.getByRole('button', { name: 'Gửi đơn mang đi', exact: true }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'Đơn đã gửi nhưng chưa lưu được' }),
  ).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
