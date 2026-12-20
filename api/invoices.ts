import { put, list, del, type ListBlobResultBlob } from '@vercel/blob';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Turn an invoice number into a safe Blob folder name, e.g. "VMP/2026/001" -> "VMP_2026_001".
// Kept in sync with the copy in the other api/ file (no shared import, to keep functions standalone).
function invoiceKey(invoiceNo: string): string {
  return invoiceNo.trim().replace(/[^A-Za-z0-9_-]/g, '_');
}

/**
 * Saved invoice data (not just the PDF), so invoices can be reopened and edited.
 *
 * Storage layout in Vercel Blob:
 *   invoices/<invoice-key>/data.json    the full invoice data
 *   invoices/<invoice-key>/invoice.pdf  the latest PDF (uploaded by /api/upload-invoice)
 *
 * GET  /api/invoices              -> { records: summaries[], legacyPdfs: [] }
 * GET  /api/invoices?invoiceNo=X  -> { invoice: full saved data }
 * POST /api/invoices              -> body { invoice, previousInvoiceNo? }
 *        previousInvoiceNo missing: a new invoice, refused if the number is already used
 *        previousInvoiceNo given:   an edit; if the number changed, the old copy is removed
 */

const token = process.env.VMPVILLA_GST_INVOICE_READ_WRITE_TOKEN;

const dataPath = (invoiceNo: string) => `invoices/${invoiceKey(invoiceNo)}/data.json`;

async function listAll(prefix?: string): Promise<ListBlobResultBlob[]> {
  const blobs: ListBlobResultBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000, token });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

// Overwritten blobs can be served stale from the CDN for a while, so bust the cache.
async function fetchJson(blob: ListBlobResultBlob) {
  const response = await fetch(`${blob.url}?v=${new Date(blob.uploadedAt).getTime()}`, {
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Could not read ${blob.pathname}`);
  return response.json();
}

async function findData(invoiceNo: string): Promise<ListBlobResultBlob | undefined> {
  const path = dataPath(invoiceNo);
  const { blobs } = await list({ prefix: path, limit: 1, token });
  return blobs.find((b) => b.pathname === path);
}

async function handleList(res: VercelResponse) {
  const blobs = await listAll();
  const dataBlobs = blobs.filter(
    (b) => b.pathname.startsWith('invoices/') && b.pathname.endsWith('/data.json')
  );

  const records = (
    await Promise.all(
      dataBlobs.map(async (blob) => {
        try {
          const data = await fetchJson(blob);
          const pdf = blobs.find((b) => b.pathname === blob.pathname.replace('data.json', 'invoice.pdf'));
          return {
            invoiceNo: data.invoiceNo,
            invoiceDate: data.invoiceDate,
            guestName: data.customer?.name || '',
            companyName: data.customer?.companyName || '',
            contactNo: data.customer?.contactNo || '',
            total: data.total || 0,
            balance: data.balance || 0,
            updatedAt: blob.uploadedAt,
            pdfUrl: pdf?.url,
          };
        } catch (error) {
          console.error('Skipping unreadable invoice', blob.pathname, error);
          return null;
        }
      })
    )
  )
    .filter((r) => r !== null)
    .sort((a, b) => new Date(b!.updatedAt).getTime() - new Date(a!.updatedAt).getTime());

  // PDFs saved before invoice data was stored. They can be viewed but not edited.
  const legacyPdfs = blobs
    .filter((b) => !b.pathname.startsWith('invoices/') && b.pathname.endsWith('.pdf'))
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
    .map((b) => ({
      url: b.url,
      downloadUrl: b.downloadUrl,
      pathname: b.pathname,
      size: b.size,
      uploadedAt: b.uploadedAt,
    }));

  return res.status(200).json({ success: true, records, legacyPdfs });
}

async function handleGet(invoiceNo: string, res: VercelResponse) {
  const blob = await findData(invoiceNo);
  if (!blob) {
    return res.status(404).json({ success: false, error: `Invoice ${invoiceNo} not found` });
  }
  const invoice = await fetchJson(blob);
  return res.status(200).json({ success: true, invoice });
}

async function handleSave(req: VercelRequest, res: VercelResponse) {
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const invoice = body?.invoice;
  const previousInvoiceNo: string | undefined = body?.previousInvoiceNo || undefined;

  if (!invoice || typeof invoice.invoiceNo !== 'string' || !invoiceKey(invoice.invoiceNo).replace(/_/g, '')) {
    return res.status(400).json({ success: false, error: 'Invoice number is required' });
  }

  const numberChanged =
    !previousInvoiceNo || invoiceKey(previousInvoiceNo) !== invoiceKey(invoice.invoiceNo);

  // Never silently overwrite a different invoice that already uses this number.
  if (numberChanged && (await findData(invoice.invoiceNo))) {
    return res.status(409).json({
      success: false,
      error: `Invoice number ${invoice.invoiceNo} is already used by another saved invoice`,
    });
  }

  const blob = await put(dataPath(invoice.invoiceNo), JSON.stringify(invoice), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
    token,
  });

  // The invoice was renumbered: remove the copy saved under the old number.
  if (previousInvoiceNo && numberChanged) {
    const oldPrefix = `invoices/${invoiceKey(previousInvoiceNo)}/`;
    const oldBlobs = await listAll(oldPrefix);
    if (oldBlobs.length) await del(oldBlobs.map((b) => b.url), { token });
  }

  return res.status(200).json({ success: true, url: blob.url, invoiceNo: invoice.invoiceNo });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === 'GET') {
      const invoiceNo = typeof req.query.invoiceNo === 'string' ? req.query.invoiceNo : '';
      return invoiceNo ? await handleGet(invoiceNo, res) : await handleList(res);
    }
    if (req.method === 'POST') {
      return await handleSave(req, res);
    }
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (error) {
    console.error('Invoices API error:', error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invoices request failed',
    });
  }
}
