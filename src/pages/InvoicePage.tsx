import React, { useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { InvoiceGenerator } from '../components/invoice/InvoiceGenerator';
import { SavedInvoices } from '../components/invoice/SavedInvoices';
import { loadInvoiceData } from '../services/invoiceStorage';
import type { InvoiceData } from '../types/invoice.types';

interface EditorState {
  /** Changing the key gives the form a fresh start with new initial data */
  key: number;
  initialData?: InvoiceData;
  /** Set when the invoice in the form is already saved under this number */
  savedInvoiceNo?: string;
}

/**
 * A copy of a saved invoice for a new bill: today's dates, nothing paid yet.
 * The bill number is kept as it was, so it can simply be bumped to the next one;
 * saving refuses a number that another invoice already uses.
 */
function duplicateInvoice(source: InvoiceData): InvoiceData {
  const now = new Date();
  return {
    ...source,
    invoiceNo: source.invoiceNo,
    invoiceDate: now,
    checkInTime: now,
    checkOutTime: now,
    customer: { ...source.customer },
    items: source.items.map((item, index) => ({ ...item, id: `${Date.now()}-${index}` })),
    amountReceived: 0,
    balance: source.total,
  };
}

export const InvoicePage: React.FC = () => {
  const [editor, setEditor] = useState<EditorState>({ key: 0 });
  const [refreshToken, setRefreshToken] = useState(0);
  const [loadingInvoiceNo, setLoadingInvoiceNo] = useState<string>('');

  const scrollToForm = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const loadSaved = async (invoiceNo: string): Promise<InvoiceData | undefined> => {
    setLoadingInvoiceNo(invoiceNo);
    try {
      const result = await loadInvoiceData(invoiceNo);
      if (!result.success || !result.invoice) {
        toast.error(result.error || `Could not open invoice ${invoiceNo}`);
        return undefined;
      }
      return result.invoice;
    } finally {
      setLoadingInvoiceNo('');
    }
  };

  const handleOpen = async (invoiceNo: string) => {
    const invoice = await loadSaved(invoiceNo);
    if (!invoice) return;
    setEditor((prev) => ({ key: prev.key + 1, initialData: invoice, savedInvoiceNo: invoice.invoiceNo }));
    toast.success(`Opened invoice ${invoice.invoiceNo} for editing`);
    scrollToForm();
  };

  const handleDuplicate = async (invoiceNo: string) => {
    const invoice = await loadSaved(invoiceNo);
    if (!invoice) return;
    const copy = duplicateInvoice(invoice);
    setEditor((prev) => ({ key: prev.key + 1, initialData: copy }));
    toast.success(`Copied from invoice ${invoiceNo}. Change the invoice number before saving.`);
    scrollToForm();
  };

  const handleNew = () => {
    setEditor((prev) => ({ key: prev.key + 1 }));
    scrollToForm();
  };

  const handleSaved = (invoiceNo: string) => {
    // Keep the form as it is; just remember it is saved and refresh the list
    setEditor((prev) => ({ ...prev, savedInvoiceNo: invoiceNo }));
    setRefreshToken((n) => n + 1);
    toast.success(`Invoice ${invoiceNo} saved`);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <Toaster position="top-center" />
      <div className="max-w-7xl mx-auto px-4">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">
            VMP Villa Home Stay - GST Invoice Generator
          </h1>
          <p className="text-gray-600">
            Create professional GST invoices for your homestay bookings
          </p>
        </div>

        <div className="max-w-7xl mx-auto px-6 mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm sm:text-base text-gray-700">
            {editor.savedInvoiceNo ? (
              <>
                Editing saved invoice{' '}
                <span className="font-semibold text-gray-900">{editor.savedInvoiceNo}</span>. Save
                again to update it.
              </>
            ) : (
              <>New invoice, not saved yet.</>
            )}
          </p>
          {(editor.savedInvoiceNo || editor.initialData) && (
            <button
              onClick={handleNew}
              className="self-start sm:self-auto bg-white border border-gray-300 text-gray-800 px-4 py-2 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium"
            >
              + New Invoice
            </button>
          )}
        </div>

        <InvoiceGenerator
          key={editor.key}
          initialData={editor.initialData}
          savedInvoiceNo={editor.savedInvoiceNo}
          onSaved={handleSaved}
        />

        <div className="mt-8">
          <SavedInvoices
            refreshToken={refreshToken}
            loadingInvoiceNo={loadingInvoiceNo}
            onOpen={handleOpen}
            onDuplicate={handleDuplicate}
          />
        </div>
      </div>
    </div>
  );
};

export default InvoicePage;
