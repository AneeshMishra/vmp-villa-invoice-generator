import { put } from '@vercel/blob';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Turn an invoice number into a safe Blob folder name, e.g. "VMP/2026/001" -> "VMP_2026_001".
// Kept in sync with the copy in the other api/ file (no shared import, to keep functions standalone).
function invoiceKey(invoiceNo: string): string {
  return invoiceNo.trim().replace(/[^A-Za-z0-9_-]/g, '_');
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Get the file from the request body
    const chunks: Buffer[] = [];

    await new Promise((resolve, reject) => {
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', resolve);
      req.on('error', reject);
    });

    const buffer = Buffer.concat(chunks);

    // With an invoice number, the PDF sits next to the saved invoice data and is
    // replaced when the invoice is edited. Without one, keep the old timestamp name.
    const invoiceNo = typeof req.query.invoiceNo === 'string' ? req.query.invoiceNo : '';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = invoiceNo
      ? `invoices/${invoiceKey(invoiceNo)}/invoice.pdf`
      : `invoice-${timestamp}.pdf`;

    // Upload to Vercel Blob with custom token
    const blob = await put(filename, buffer, {
      access: 'public',
      contentType: 'application/pdf',
      addRandomSuffix: false,
      allowOverwrite: Boolean(invoiceNo),
      cacheControlMaxAge: 60,
      token: process.env.VMPVILLA_GST_INVOICE_READ_WRITE_TOKEN,
    });

    return res.status(200).json({
      success: true,
      url: blob.url,
      downloadUrl: blob.downloadUrl,
      pathname: blob.pathname,
      size: blob.size,
    });
  } catch (error) {
    console.error('Upload error:', error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Upload failed',
    });
  }
}
