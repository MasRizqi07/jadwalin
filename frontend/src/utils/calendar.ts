import type { BookingReceipt, TenantBooking } from '../types';

function formatIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', '\\n');
}

export function buildBookingIcs(receipt: BookingReceipt): string {
  const nowStamp = formatIcsUtc(new Date().toISOString());
  const start = formatIcsUtc(receipt.slotStart);
  const end = formatIcsUtc(receipt.slotEnd);
  const summary = escapeIcsText(`Jadwalin: ${receipt.serviceName}`);
  const location = escapeIcsText(`${receipt.area}, ${receipt.city}`);
  const description = escapeIcsText(
    `Kode booking: ${receipt.bookingCode}\nLayanan: ${receipt.serviceName} (${receipt.category})\nDurasi: ${receipt.durationMinutes} menit`
  );

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jadwalin//Booking Calendar//ID',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${receipt.bookingId}@jadwalin.id`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${summary}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Prefix spreadsheet formula triggers (=, +, -, @) to prevent CSV formula injection.
function sanitizeCsvCell(raw: string | number | null | undefined): string {
  const text = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildBookingsCsv(bookings: TenantBooking[]): string {
  const headers = [
    'Kode Booking', 'Layanan', 'Jadwal WIB', 'Status', 'Pembayaran',
    'Split', 'Nominal (IDR)', 'Komisi (IDR)', 'Nama Pemesan', 'Email', 'Telepon'
  ];
  const rows = bookings.map((b) => [
    b.bookingCode ?? b.id,
    b.serviceName,
    new Date(b.slotStart).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }),
    b.status,
    b.paymentStatus ?? '',
    b.splitStatus ?? '',
    b.amountIdr ?? '',
    b.commissionIdr ?? '',
    b.customerName ?? '',
    b.customerEmail ?? '',
    b.customerPhone ?? ''
  ].map(sanitizeCsvCell).join(','));

  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
}
