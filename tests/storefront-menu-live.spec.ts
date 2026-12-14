import { expect, test } from '@playwright/test'
import { envelope } from './helpers.js'

test('updates open item details and cart prices on a menu revision', async ({ page }) => {
  const category = { id: '10000000-0000-4000-8000-000000000001', name: 'Coffee' }
  const item = {
    id: '20000000-0000-4000-8000-000000000001',
    name: 'Iced coffee',
    price: '40000',
    description: 'Original description',
    category,
    optionGroups: [],
  }
  await page.addInitScript(() => {
    localStorage.setItem('coffee_shop_language', 'en')
    class MenuEventSource extends EventTarget {
      static readonly OPEN = 1
      readonly readyState = MenuEventSource.OPEN
      private readonly relay = (event: Event) => {
        this.dispatchEvent(new MessageEvent('menu.changed', { data: (event as CustomEvent<string>).detail }))
      }

      constructor() {
        super()
        window.addEventListener('test:menu-revision', this.relay)
      }

      close() {
        window.removeEventListener('test:menu-revision', this.relay)
      }
    }
    Object.defineProperty(window, 'EventSource', { value: MenuEventSource })
  })
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 503 }))
  await page.route('**/api/v1/customers/me', (route) => route.fulfill({ status: 401 }))
  await page.route('**/api/v1/menu/public/categories', (route) => route.fulfill({ json: envelope([category]) }))
  let available = true
  await page.route('**/api/v1/menu/public/items?*', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')
    const list = available && (!ids || ids.split(',').includes(item.id)) ? [item] : []
    return route.fulfill({ json: envelope({ list, totalItems: list.length, totalPages: 1, currentPage: 1 }) })
  })

  await page.goto('/menu')
  await page.getByRole('region', { name: 'Menu items' }).getByRole('button', { name: 'Add', exact: true }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByText('Original description')).toBeVisible()

  item.name = 'Iced milk coffee'
  item.description = 'Updated description'
  item.price = '65000'
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('test:menu-revision', { detail: 'updated' })))
  await expect(modal.getByText('Updated description')).toBeVisible()
  await expect(modal.getByRole('button', { name: /add to cart/i })).toContainText(/65[.,]000/)
  await modal.getByRole('button', { name: /add to cart/i }).click()
  await expect(modal.getByRole('heading', { name: item.name, exact: true })).toBeVisible()

  await page.goto('/cart')
  await expect(page.getByRole('heading', { name: item.name, exact: true })).toBeVisible()
  await expect(page.getByText(/65[.,]000/).first()).toBeVisible()

  item.price = '70000'
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('test:menu-revision', { detail: 'repriced' })))
  await expect(page.getByText(/70[.,]000/).first()).toBeVisible()

  available = false
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('test:menu-revision', { detail: 'unavailable' })))
  await expect(page.getByText('This item or option is no longer available')).toBeVisible()
})
