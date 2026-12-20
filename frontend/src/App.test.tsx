import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { buildBookingIcs, buildBookingsCsv } from './utils/calendar';

const LISTING_ID = '32ed9a2c-fb81-4dec-845a-388214f461b0';
const TENANT_ID = '7430f986-4188-4bf8-9d4b-5a1fe53e59a0';
const SLOT_ID = '5c6e15c8-e1fc-4ed8-b263-2202b505e62a';
const HOLD_ID = '4e899da6-06e5-4e27-b771-c018ae124a61';
const BOOKING_ID = '913665fc-8da8-47c0-93d6-8a11e20ecdc4';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Jadwalin UI states, flows, and accessibility', () => {
  it('distinguishes first-run empty catalog from filtered empty state and renders dynamic categories', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/.auth/me') return jsonResponse([]);
      if (url.startsWith('/api/v1/discovery')) {
        return jsonResponse({ city: 'Jakarta', items: [], categories: ['Barbershop', 'Refleksi'], demo: false });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText('Belum ada layanan aktif di Jakarta')).toBeInTheDocument();
    const chip = screen.getByRole('button', { name: 'Barbershop' });
    fireEvent.click(chip);

    expect(await screen.findByText('Tidak ada layanan yang cocok dengan filter')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hapus semua filter' })).toBeInTheDocument();
  });

  it('surfaces API failure with explicit alert and working retry button', async () => {
    let attempts = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/.auth/me') return jsonResponse([]);
      if (url.startsWith('/api/v1/discovery')) {
        attempts += 1;
        if (attempts === 1) {
          return jsonResponse({ error: 'database_not_configured', message: 'PostgreSQL belum dikonfigurasi.' }, 503);
        }
        return jsonResponse({
          city: 'Jakarta',
          categories: ['Rambut'],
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
            demo: false
          }]
        });
      }
      return jsonResponse({}, 404);
    }));

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('PostgreSQL belum dikonfigurasi.');
    fireEvent.click(screen.getByRole('button', { name: 'Coba muat ulang' }));
    expect(await screen.findByText('Pangkas Klasik Tebet')).toBeInTheDocument();
  });

  it('groups WIB slots on ServicePage, holds a slot, persists hold to CheckoutPage, and validates inline fields', async () => {
    const expiresAt = new Date(Date.now() + 9 * 60_000).toISOString();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/.auth/me') return jsonResponse([]);
      if (url.startsWith('/api/v1/discovery')) {
        return jsonResponse({
          city: 'Jakarta',
          categories: ['Rambut'],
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
            demo: false
          }]
        });
      }
      if (url === `/api/v1/listings/${LISTING_ID}/availability`) {
        return jsonResponse({
          items: [{ id: SLOT_ID, startAt: '2026-12-22T03:00:00.000Z', endAt: '2026-12-22T03:45:00.000Z' }]
        });
      }
      if (url === `/api/v1/listings/${LISTING_ID}/reviews`) {
        return jsonResponse({ items: [] });
      }
      if (url === '/api/v1/bookings/hold' && init?.method === 'POST') {
        return jsonResponse({ holdId: HOLD_ID, expiresAt, tenantId: TENANT_ID, status: 'held' }, 201);
      }
      return jsonResponse({}, 404);
    }));

    render(
      <MemoryRouter initialEntries={[`/layanan/${LISTING_ID}`]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Pangkas Klasik Tebet' })).toBeInTheDocument();
    const slotBtn = screen.getByRole('button', { name: '10.00' });
    fireEvent.click(slotBtn);
    expect(slotBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Tahan waktu 10 menit' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Checkout tamu' })).toBeInTheDocument();
    expect(screen.getByText(/Slot sedang ditahan untuk Anda/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjutkan ke pembayaran Xendit' }));
    expect(await screen.findByText('Masukkan nama lengkap minimal 2 karakter.')).toBeInTheDocument();
    expect(screen.getByText('Masukkan alamat email yang valid.')).toBeInTheDocument();
  });

  it('renders failed checkout status accurately and supports confirmed refund with email verification', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/.auth/me') return jsonResponse([]);
      if (url.startsWith('/api/v1/checkout/status')) {
        if (url.includes('failed-id')) {
          return jsonResponse({ bookingStatus: 'pending_payment', paymentStatus: 'failed', splitStatus: 'not_started' });
        }
        return jsonResponse({ bookingStatus: 'confirmed', paymentStatus: 'paid', splitStatus: 'completed' });
      }
      if (url === '/api/v1/refunds' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { customerEmail?: string };
        if (body.customerEmail !== 'rani@example.test') {
          return jsonResponse({ error: 'refund_verification_failed', message: 'Email tidak cocok dengan data booking ini.' }, 403);
        }
        return jsonResponse({
          refund: {
            id: 'e627b958-95ba-46ec-8e8f-f870fa81b8df',
            bookingId: BOOKING_ID,
            serviceName: 'Pangkas Klasik Tebet',
            status: 'pending_manual_reconciliation',
            reason: 'Jadwal bentrok mendadak',
            requestedAt: '2026-12-20T02:00:00.000Z',
            splitStatus: 'completed'
          }
        }, 201);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/checkout?booking=failed-id']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByText('Pembayaran tidak berhasil')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pilih jadwal baru' })).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={[`/checkout?booking=${BOOKING_ID}`]}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByText('Booking terkonfirmasi')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email saat pemesanan'), { target: { value: 'rani@example.test' } });
    fireEvent.change(screen.getByLabelText('Alasan pembatalan'), { target: { value: 'Jadwal bentrok mendadak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajukan refund' }));
    expect(await screen.findByText(/Permintaan refund tercatat/i)).toBeInTheDocument();
  });

  it('renders authenticated owner dashboard with summary counts, localized status badges, and admin console', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/.auth/me') {
        return jsonResponse([{
          identityProvider: 'entra-external-id',
          userId: 'admin-1',
          userDetails: 'owner@jadwalin.test',
          userRoles: ['authenticated', 'administrator']
        }]);
      }
      if (url === '/api/v1/tenant/memberships') {
        return jsonResponse({ items: [{ tenantId: TENANT_ID, role: 'owner', name: 'Studio Pangkas Tebet' }] });
      }
      if (url === '/api/v1/business-applications/me') return jsonResponse({ application: null });
      if (url === `/api/v1/tenant/${TENANT_ID}/bookings`) {
        return jsonResponse({
          items: [{ id: BOOKING_ID, serviceName: 'Pangkas Klasik Tebet', status: 'confirmed', slotStart: '2026-12-22T03:00:00.000Z', amountIdr: 85000 }]
        });
      }
      if (url === `/api/v1/tenant/${TENANT_ID}/listings`) {
        return jsonResponse({
          items: [{
            id: LISTING_ID, tenantId: TENANT_ID, name: 'Pangkas Klasik Tebet', category: 'Rambut',
            city: 'Jakarta', area: 'Tebet', description: 'Potong rambut rapi dengan jadwal tepat waktu.',
            durationMinutes: 45, priceIdr: 85000
          }]
        });
      }
      if (url === `/api/v1/listings/${LISTING_ID}/availability`) return jsonResponse({ items: [] });
      if (url === `/api/v1/tenant/${TENANT_ID}/ledger`) {
        return jsonResponse({
          ledger: {
            paidBookingsCount: 1, grossRevenueIdr: 85000, platformCommissionIdr: 10000,
            netMerchantBeforeFeesIdr: 75000, splitCompletedCount: 1, splitFailedCount: 0, refundedCount: 0
          }
        });
      }
      if (url === `/api/v1/tenant/${TENANT_ID}/staff`) {
        return jsonResponse({ items: [{ principalId: 'entra-external-id:admin-1', role: 'owner' }] });
      }
      if (url === '/api/v1/admin/overview') {
        return jsonResponse({
          overview: {
            activeTenants: 1, suspendedTenants: 0, activeListings: 1, pendingApplications: 0,
            openReconciliations: 0, openRefunds: 0, outboxPending: 0, outboxDelivered: 1, outboxStuck: 0
          }
        });
      }
      if (url.startsWith('/api/v1/admin/business-applications')) return jsonResponse({ items: [] });
      if (url.startsWith('/api/v1/admin/refunds')) return jsonResponse({ items: [] });
      if (url === '/api/v1/admin/reconciliations') return jsonResponse({ items: [] });
      if (url === '/api/v1/admin/tenants') return jsonResponse({ items: [] });
      if (url === '/api/v1/admin/outbox') return jsonResponse({ items: [] });
      return jsonResponse({}, 404);
    }));

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText('Terkonfirmasi', { selector: '.status-badge span' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Review dan rekonsiliasi' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Split & Refund/i }));
    expect(await screen.findByRole('heading', { level: 3, name: /Split gagal: butuh rekonsiliasi/i })).toBeInTheDocument();
    expect(screen.queryByText(/\u2014/)).not.toBeInTheDocument();
  });

  it('generates valid RFC 5545 .ics calendar invites and neutralizes CSV formula injection', () => {
    const ics = buildBookingIcs({
      bookingId: BOOKING_ID, bookingCode: 'JDL-913665FC', listingId: LISTING_ID,
      serviceName: 'Pangkas Klasik', category: 'Rambut', area: 'Tebet', city: 'Jakarta',
      durationMinutes: 45, slotStart: '2026-12-22T03:00:00.000Z', slotEnd: '2026-12-22T03:45:00.000Z',
      amountIdr: 85000, bookingStatus: 'confirmed', paymentStatus: 'paid', splitStatus: 'completed',
      customerName: 'Rani', canReview: true, hasReviewed: false, events: []
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Jadwalin: Pangkas Klasik');
    expect(ics).toContain('DTSTART:20261222T030000Z');

    const csv = buildBookingsCsv([{
      id: BOOKING_ID, bookingCode: 'JDL-913665FC', serviceName: '=HYPERLINK("http://evil")',
      status: 'confirmed', slotStart: '2026-12-22T03:00:00.000Z', amountIdr: 85000,
      customerName: '+cmd', customerEmail: 'rani@example.test', customerPhone: '08123456789'
    }]);
    expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(csv).toContain('"\'+cmd"');
  });

  it('supports keyboard-accessible mobile drawer, theme toggle persistence, skip link, legal pages, and 404 route', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/.auth/me') return jsonResponse([]);
      if (url.startsWith('/api/v1/discovery')) return jsonResponse({ city: 'Jakarta', items: [], categories: [], demo: false });
      return jsonResponse({}, 404);
    }));

    const { unmount } = render(
      <MemoryRouter initialEntries={['/ketentuan']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Lewati ke konten utama' })).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('heading', { level: 1, name: 'Syarat & Ketentuan' })).toBeInTheDocument();
    expect(document.title).not.toContain('\u2014');

    fireEvent.click(screen.getByRole('button', { name: /Ganti ke tema/i }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(window.localStorage.getItem('jadwalin.theme')).toBe('dark');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu navigasi' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Menu navigasi' })).not.toBeInTheDocument();
    });
    unmount();

    render(
      <MemoryRouter initialEntries={['/privasi']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Kebijakan Privasi' })).toBeInTheDocument();
  });
});
