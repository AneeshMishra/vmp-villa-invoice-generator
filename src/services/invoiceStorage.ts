import type { InvoiceData } from '../types/invoice.types';

export interface StoredInvoice {
  url: string;
  downloadUrl: string;
  pathname: string;
  size: number;
  uploadedAt: string;
}

export interface UploadResponse {
  success: boolean;
  url?: string;
  downloadUrl?: string;
  pathname?: string;
  size?: number;
  error?: string;
}

/**
 * Upload a PDF invoice to Vercel Blob Storage
 */
export async function uploadInvoice(pdfBlob: Blob, invoiceNo?: string): Promise<UploadResponse> {
  try {
    const query = invoiceNo ? `?invoiceNo=${encodeURIComponent(invoiceNo)}` : '';
    const response = await fetch(`/api/upload-invoice${query}`, {
      method: 'POST',
      body: pdfBlob,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }

    return data;
  } catch (error) {
    console.error('Upload error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Upload failed',
    };
  }
}

/** Summary of a saved invoice, as shown in the saved invoices list. */
export interface InvoiceRecordSummary {
  invoiceNo: string;
  invoiceDate: string;
  guestName: string;
  companyName: string;
  contactNo: string;
  total: number;
  balance: number;
  updatedAt: string;
  pdfUrl?: string;
}

export interface InvoiceListResponse {
  success: boolean;
  records?: InvoiceRecordSummary[];
  legacyPdfs?: StoredInvoice[];
  error?: string;
}

async function requestJson<T extends { success: boolean; error?: string }>(
  url: string,
  init?: RequestInit
): Promise<T> {
  try {
    const response = await fetch(url, init);
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return { ...data, success: false, error: data.error || `Request failed (${response.status})` };
    }
    return data;
  } catch (error) {
    console.error('Request error:', url, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Request failed',
    } as T;
  }
}

/** Dates are stored as ISO strings; turn them back into Date objects. */
export function reviveInvoiceData(raw: Record<string, unknown>): InvoiceData {
  const data = raw as unknown as InvoiceData;
  return {
    ...data,
    invoiceDate: new Date(data.invoiceDate),
    checkInTime: new Date(data.checkInTime),
    checkOutTime: new Date(data.checkOutTime),
  };
}

/**
 * Save the full invoice data. Pass previousInvoiceNo when editing an invoice that was
 * already saved, so it is updated (or renamed) instead of refused as a duplicate number.
 */
export function saveInvoiceData(
  invoice: InvoiceData,
  previousInvoiceNo?: string
): Promise<{ success: boolean; error?: string }> {
  return requestJson('/api/invoices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invoice, previousInvoiceNo }),
  });
}

/** List saved invoices, plus older PDFs that were saved without their data. */
export function listInvoiceRecords(): Promise<InvoiceListResponse> {
  return requestJson('/api/invoices', { cache: 'no-store' });
}

/** Load one saved invoice so it can be edited. */
export async function loadInvoiceData(
  invoiceNo: string
): Promise<{ success: boolean; invoice?: InvoiceData; error?: string }> {
  const result = await requestJson<{ success: boolean; invoice?: Record<string, unknown>; error?: string }>(
    `/api/invoices?invoiceNo=${encodeURIComponent(invoiceNo)}`,
    { cache: 'no-store' }
  );
  return result.success && result.invoice
    ? { success: true, invoice: reviveInvoiceData(result.invoice) }
    : { success: false, error: result.error || 'Invoice not found' };
}

/**
 * Download an invoice by opening it in a new tab
 */
export function downloadInvoice(url: string, filename?: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'invoice.pdf';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Get a user-friendly filename from the pathname
 */
export function getInvoiceDisplayName(pathname: string): string {
  // Extract just the filename from pathname
  const parts = pathname.split('/');
  const filename = parts[parts.length - 1];

  // Try to parse the date from the filename (format: invoice-YYYY-MM-DDTHH-MM-SS-mmmZ.pdf)
  const match = filename.match(/invoice-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})/);

  if (match) {
    const [, year, month, day, hour, minute, second] = match;
    const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
    return `Invoice - ${date.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }

  return filename.replace('.pdf', '');
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
