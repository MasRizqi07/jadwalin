import { expect, test, type Page } from '@playwright/test';

const LISTING_ID = '32ed9a2c-fb81-4dec-845a-388214f461b0';
const TENANT_ID = '7430f986-4188-4bf8-9d4b-5a1fe53e59a0';
const SLOT_ID = '5c6e15c8-e1fc-4ed8-b263-2202b505e62a';
const HOLD_ID = '4e899da6-06e5-4e27-b771-c018ae124a61';
const BOOKING_ID = '913665fc-8da8-47c0-93d6-8a11e20ecdc4';

async function mockApi(page: Page, options: { authenticatedAdmin?: boolean } = {}) {
  await page.route('**/.auth/me', async (route) => {
    const body = options.authenticatedAdmin
      ? [{ identityProvider: 'entra-external-id', userId: 'owner-1', userDetails: 'owner@jadwalin.test', userRoles: ['authenticated', 'administrator'] }]
      : [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    if (path === '/api/v1/discovery') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          city: 'Jakarta',
          total: 1,
          page: 1,
          totalPages: 1,
          categories: ['Rambut', 'Kesehatan'],
          areas: ['Tebet', 'Kemang'],
          demo: false,
          items: [{
            id: LISTING_ID,
            tenantId: TENANT_ID,
            name: 'Pangkas Klasik Tebet',
            category: 'Rambut',
            city: 'Jakarta',
            area: 'Tebet',
            description: 'Potong rambut rapi dengan jadwal tepat waktu.',
            durationMinutes: 45,
            priceIdr: 85000,
            demo: false,
            averageRating: 4.9,
            reviewCount: 1
          }]
        })
      });
    }

    if (path === `/api/v1/listings/${LISTING_ID}/availability`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: SLOT_ID, startAt: '2026-12-22T03:00:00.000Z', endAt: '2026-12-22T03:45:00.000Z' }]
        })
      });
    }

    if (path === `/api/v1/listings/${LISTING_ID}/reviews`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{
            id: 'c8f5126f-2f9f-4e65-9614-1fb9b9e6d5ef',
            listingId: LISTING_ID,
            reviewerName: 'Rani',
            rating: 5,
            comment: 'Pelayanan tepat waktu dan tempat bersih.',
            createdAt: '2026-12-20T03:00:00.000Z'
          }]
        })
      });
    }

    if (path === '/api/v1/bookings/hold' && method === 'POST') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ holdId: HOLD_ID, expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(), tenantId: TENANT_ID, status: 'held' })
      });
    }

    if (path === '/api/v1/bookings/lookup' && method === 'POST') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          receipt: {
            bookingId: BOOKING_ID,
            bookingCode: 'JDL-913665FC',
            listingId: LISTING_ID,
            serviceName: 'Pangkas Klasik Tebet',
            category: 'Rambut',
            area: 'Tebet',
            city: 'Jakarta',
            durationMinutes: 45,
            slotStart: '2026-12-22T03:00:00.000Z',
            slotEnd: '2026-12-22T03:45:00.000Z',
            amountIdr: 85000,
            bookingStatus: 'confirmed',
            paymentStatus: 'paid',
            splitStatus: 'completed',
            customerName: 'Rani',
            canReview: true,
            hasReviewed: false,
            events: [{ eventType: 'payment_confirmed', fromStatus: 'pending_payment', toStatus: 'confirmed', createdAt: '2026-12-20T02:00:00.000Z' }]
          }
        })
      });
    }

    if (path === '/api/v1/tenant/memberships') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ tenantId: TENANT_ID, role: 'owner', name: 'Studio Tebet' }] }) });
    }
    if (path === '/api/v1/business-applications/me') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ application: null }) });
    }
    if (path === `/api/v1/tenant/${TENANT_ID}/bookings`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{
            id: BOOKING_ID, bookingCode: 'JDL-913665FC', serviceName: 'Pangkas Klasik Tebet', status: 'confirmed',
            slotStart: '2026-12-22T03:00:00.000Z', amountIdr: 85000, paymentStatus: 'paid', splitStatus: 'completed',
            customerName: 'Rani', customerEmail: 'rani@example.test', customerPhone: '+628123456789'
          }]
        })
      });
    }
    if (path === `/api/v1/tenant/${TENANT_ID}/listings`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{
            id: LISTING_ID, tenantId: TENANT_ID, name: 'Pangkas Klasik Tebet', category: 'Rambut',
            city: 'Jakarta', area: 'Tebet', description: 'Potong rambut rapi dengan jadwal tepat waktu.',
            durationMinutes: 45, priceIdr: 85000, status: 'active'
          }]
        })
      });
    }
    if (path === `/api/v1/tenant/${TENANT_ID}/ledger`) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ledger: {
            paidBookingsCount: 1, grossRevenueIdr: 85000, platformCommissionIdr: 10000,
            netMerchantBeforeFeesIdr: 75000, splitCompletedCount: 1, splitFailedCount: 0, refundedCount: 0
          }
        })
      });
    }
    if (path === `/api/v1/tenant/${TENANT_ID}/staff`) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ principalId: 'entra-external-id:owner-1', role: 'owner' }] }) });
    }
    if (path === '/api/v1/admin/overview') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          overview: { activeTenants: 1, suspendedTenants: 0, activeListings: 1, pendingApplications: 0, openReconciliations: 0, openRefunds: 0, outboxPending: 0, outboxDelivered: 1, outboxStuck: 0 }
        })
      });
    }
    if (path.startsWith('/api/v1/admin/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) });
    }

    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not_found' }) });
  });
}

test('desktop 1440px end-to-end consumer, booking receipt, theme toggle, owner & admin flows with zero console errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, { authenticatedAdmin: true });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pesan jadwal layanan lokal di Jakarta');
  await expect(page.getByText('Pangkas Klasik Tebet')).toBeVisible();

  // Verify Light -> Dark mode toggle and zero horizontal overflow
  await page.getByRole('button', { name: /Ganti ke tema gelap/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflowDesktop).toBe(false);

  // Consumer flow: Directory -> Service -> Hold -> Checkout
  await page.getByRole('link', { name: /Pangkas Klasik Tebet/i }).click();
  await expect(page.getByText('Pelayanan tepat waktu dan tempat bersih.')).toBeVisible();
  await page.getByRole('button', { name: '10.00' }).click();
  await page.getByRole('button', { name: 'Tahan waktu 10 menit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout tamu' })).toBeVisible();
  await expect(page.getByText(/Slot sedang ditahan untuk Anda/i)).toBeVisible();

  // Self-service booking lookup
  await page.goto('/pesanan');
  await page.getByLabel('Kode atau ID booking').fill('JDL-913665FC');
  await page.getByLabel('Email saat pemesanan').fill('rani@example.test');
  await page.getByRole('button', { name: 'Cari pesanan' }).click();
  await expect(page.getByText(/Kode booking · JDL-913665FC/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan ke kalender (.ics)' })).toBeVisible();

  // Owner & Admin tabbed dashboard
  await page.goto('/dashboard');
  await expect(page.getByRole('tab', { name: 'Booking' })).toBeVisible();
  await page.getByRole('tab', { name: 'Layanan & Jadwal' }).click();
  await expect(page.getByRole('button', { name: 'Generator jadwal mingguan' })).toBeVisible();
  await page.getByRole('tab', { name: 'Keuangan' }).click();
  await expect(page.getByText('Keuangan & split Xendit')).toBeVisible();
  await page.getByRole('tab', { name: 'Tim Usaha' }).click();
  await expect(page.getByText('entra-external-id:owner-1')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Review dan rekonsiliasi' })).toBeVisible();

  // Legal pages
  await page.goto('/ketentuan');
  await expect(page.getByRole('heading', { level: 1, name: 'Syarat & Ketentuan' })).toBeVisible();
  await page.goto('/privasi');
  await expect(page.getByRole('heading', { level: 1, name: 'Kebijakan Privasi' })).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

for (const vp of [
  { name: 'tablet 768px', width: 768, height: 1024 },
  { name: 'mobile 375px', width: 375, height: 812 }
]) {
  test(`${vp.name}: zero horizontal overflow, >=44px tap targets, and Escape-closable drawer`, async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await mockApi(page);

    for (const route of ['/', '/pesanan', '/dashboard', '/ketentuan']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBe(false);
    }

    await page.goto('/');
    const menuBtn = page.getByRole('button', { name: 'Menu' });
    const box = await menuBtn.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await menuBtn.click();
    await expect(page.getByRole('dialog', { name: 'Menu navigasi' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Menu navigasi' })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
}
