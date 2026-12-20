import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  listInvoiceRecords,
  downloadInvoice,
  getInvoiceDisplayName,
  formatFileSize,
  type StoredInvoice,
  type InvoiceRecordSummary,
} from '../../services/invoiceStorage';

interface SavedInvoicesProps {
  /** Change this to reload the list, e.g. after a save */
  refreshToken?: number;
  /** The invoice being opened right now, to show it is loading */
  loadingInvoiceNo?: string;
  onOpen: (invoiceNo: string) => void;
  onDuplicate: (invoiceNo: string) => void;
}

const formatCurrency = (amount: number) =>
  `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (value: string) => {
  const date = new Date(value);
  return isNaN(date.getTime())
    ? '-'
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const SavedInvoices: React.FC<SavedInvoicesProps> = ({
  refreshToken = 0,
  loadingInvoiceNo,
  onOpen,
  onDuplicate,
}) => {
  const [records, setRecords] = useState<InvoiceRecordSummary[]>([]);
  const [legacyPdfs, setLegacyPdfs] = useState<StoredInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [search, setSearch] = useState('');

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await listInvoiceRecords();
    if (result.success) {
      setRecords(result.records || []);
      setLegacyPdfs(result.legacyPdfs || []);
    } else {
      setError(result.error || 'Failed to load invoices');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices, refreshToken]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return records;
    return records.filter((r) =>
      [r.invoiceNo, r.guestName, r.companyName, r.contactNo].some((field) =>
        (field || '').toLowerCase().includes(query)
      )
    );
  }, [records, search]);

  const actionButton =
    'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="bg-white rounded-lg shadow-lg p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-gray-800">Saved Invoices</h2>
        <button
          onClick={loadInvoices}
          disabled={loading}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium flex items-center gap-2 text-sm sm:text-base disabled:opacity-50"
        >
          <svg className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          Refresh
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by guest name, invoice number, company or phone"
        aria-label="Search saved invoices"
        className="w-full mb-4 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
      />

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      {loading && records.length === 0 ? (
        <p className="text-center py-12 text-gray-600">Loading saved invoices...</p>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12">
          <h3 className="text-sm font-medium text-gray-900">
            {search ? 'No invoices match your search' : 'No saved invoices'}
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            {search
              ? 'Try part of the guest name or invoice number.'
              : 'Save an invoice to see it here. You can reopen and edit it later.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Invoice
                </th>
                <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden md:table-cell">
                  Date
                </th>
                <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider hidden sm:table-cell">
                  Total
                </th>
                <th className="px-3 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filtered.map((record) => {
                const busy = loadingInvoiceNo === record.invoiceNo;
                return (
                  <tr key={record.invoiceNo} className="hover:bg-gray-50">
                    <td className="px-3 py-3">
                      <div className="text-sm font-medium text-gray-900 break-words">
                        {record.guestName || 'Unnamed guest'}
                        {record.companyName && (
                          <span className="text-gray-500 font-normal"> · {record.companyName}</span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 break-all">
                        {record.invoiceNo}
                        <span className="md:hidden"> · {formatDate(record.invoiceDate)}</span>
                        <span className="sm:hidden"> · {formatCurrency(record.total)}</span>
                      </div>
                      {record.balance > 0.005 && (
                        <div className="text-xs text-red-600">Balance due {formatCurrency(record.balance)}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-600 hidden md:table-cell">
                      {formatDate(record.invoiceDate)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-900 text-right hidden sm:table-cell">
                      {formatCurrency(record.total)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          onClick={() => onOpen(record.invoiceNo)}
                          disabled={Boolean(loadingInvoiceNo)}
                          className={`${actionButton} bg-blue-50 text-blue-700 hover:bg-blue-100`}
                        >
                          {busy ? 'Opening…' : 'Edit'}
                        </button>
                        <button
                          onClick={() => onDuplicate(record.invoiceNo)}
                          disabled={Boolean(loadingInvoiceNo)}
                          className={`${actionButton} bg-gray-100 text-gray-700 hover:bg-gray-200`}
                        >
                          Duplicate
                        </button>
                        {record.pdfUrl && (
                          <a
                            href={`${record.pdfUrl}?v=${new Date(record.updatedAt).getTime()}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${actionButton} bg-green-50 text-green-700 hover:bg-green-100`}
                          >
                            PDF
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-4 text-sm text-gray-500 text-center">
            {search
              ? `${filtered.length} of ${records.length} invoices`
              : `Total: ${records.length} invoice${records.length !== 1 ? 's' : ''}`}
          </div>
        </div>
      )}

      {legacyPdfs.length > 0 && (
        <details className="mt-6 border-t border-gray-200 pt-4">
          <summary className="cursor-pointer text-sm font-medium text-gray-700">
            Older PDFs ({legacyPdfs.length}) saved before editing was available
          </summary>
          <p className="mt-2 text-xs text-gray-500">
            These were saved as PDFs only, so they can be viewed but not reopened for editing.
          </p>
          <ul className="mt-2 divide-y divide-gray-100">
            {legacyPdfs.map((pdf) => (
              <li key={pdf.pathname} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-gray-800 break-words">
                  {getInvoiceDisplayName(pdf.pathname)}
                  <span className="text-gray-400"> · {formatFileSize(pdf.size)}</span>
                </span>
                <span className="flex gap-3 shrink-0">
                  <a href={pdf.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800">
                    View
                  </a>
                  <button
                    onClick={() => downloadInvoice(pdf.url, getInvoiceDisplayName(pdf.pathname) + '.pdf')}
                    className="text-green-600 hover:text-green-800"
                  >
                    Download
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};
