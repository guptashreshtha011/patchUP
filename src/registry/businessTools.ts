import type { UtilityTool } from '../types/tool';

const loadBusinessEngine = () => import('../engines/businessEngine');

export const businessTools: UtilityTool[] = [
  {
    id: 'business-quick-docs',
    title: 'Quick Docs',
    description: 'Write, format & edit notes, letters, or .docx files offline and export to PDF or Word.',
    category: 'business',
    icon: 'FileText',
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'text/markdown',
      '.docx',
      '.md',
      '.txt',
    ],
    keywords: ['docs', 'word', 'docx', 'document', 'editor', 'notes', 'letter', 'pdf', 'markdown'],
    popular: true,
    requiresInternet: false,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the Quick Docs editor above.');
    },
    customComponent: () => import('../components/interactive/QuickDocs'),
  },
  {
    id: 'business-quick-sheets',
    title: 'Quick Sheets',
    description: 'Create & edit spreadsheets with formulas, sorting & charts, then export .xlsx, .csv, or PDF.',
    category: 'business',
    icon: 'FileSpreadsheet',
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      '.xlsx',
      '.xls',
      '.csv',
    ],
    keywords: ['sheets', 'excel', 'xlsx', 'csv', 'spreadsheet', 'table', 'sum', 'budget'],
    popular: true,
    requiresInternet: false,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the Quick Sheets editor above.');
    },
    customComponent: () => import('../components/interactive/QuickSheets'),
  },
  {
    id: 'business-invoice-pdf',
    title: 'Invoice Generator (PDF)',
    description: 'Create PDF invoices with logo, GST split, UPI payment QR & signature offline.',
    category: 'business',
    icon: 'FileSpreadsheet',
    acceptedMimeTypes: [],
    keywords: ['invoice', 'bill', 'pdf', 'freelance', 'tax', 'gst', 'upi', 'client'],
    popular: true,
    outputType: 'preview',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive Invoice Generator above.');
    },
    customComponent: () => import('../components/interactive/InvoiceGenerator'),
  },
  {
    id: 'business-receipt-pdf',
    title: 'Receipt Generator (PDF)',
    description: 'Issue a quick stamped PDF payment receipt right from your phone.',
    category: 'business',
    icon: 'Receipt',
    acceptedMimeTypes: [],
    keywords: ['receipt', 'payment', 'proof', 'pdf', 'paid'],
    outputType: 'file',
    actionLabel: 'Generate Receipt PDF',
    inputs: [
      { id: 'merchant', type: 'text', label: 'Received by', defaultValue: 'My Shop', required: true },
      { id: 'payer', type: 'text', label: 'Received from', defaultValue: 'Customer Name', required: true },
      { id: 'amount', type: 'number', label: 'Amount paid', defaultValue: 100, required: true },
      { id: 'currency', type: 'select', label: 'Currency', defaultValue: '$', options: [{ label: 'USD ($)', value: '$' }, { label: 'EUR (€)', value: '€' }, { label: 'GBP (£)', value: '£' }, { label: 'INR (Rs. )', value: 'Rs. ' }] },
      { id: 'method', type: 'select', label: 'Payment method', defaultValue: 'UPI / Transfer', options: [{ label: 'UPI / Transfer', value: 'UPI / Transfer' }, { label: 'Card', value: 'Card' }, { label: 'Cash', value: 'Cash' }] },
      { id: 'purpose', type: 'text', label: 'For / Purpose', defaultValue: 'Service payment' },
    ],
    loadProcessor: () =>
      loadBusinessEngine().then((m) => (ctx) =>
        m.generateReceiptPdf({
          merchant: ctx.getString('merchant'),
          payer: ctx.getString('payer'),
          amount: ctx.getNumber('amount', 0),
          currency: ctx.getString('currency', '$'),
          method: ctx.getString('method', 'Cash'),
          purpose: ctx.getString('purpose', 'Payment'),
        })
      ),
  },
  {
    id: 'business-expense-split',
    title: 'Expense / Bill Split',
    description: 'Split team expenses or shared bills evenly with optional tax.',
    category: 'business',
    icon: 'DollarSign',
    acceptedMimeTypes: [],
    keywords: ['split', 'expense', 'bill', 'share', 'cost'],
    outputType: 'text',
    actionLabel: 'Split Expense',
    inputs: [
      { id: 'total', type: 'number', label: 'Subtotal amount', defaultValue: 240, required: true },
      { id: 'tax', type: 'number', label: 'Tax / service fee', defaultValue: 8, unit: '%' },
      { id: 'people', type: 'number', label: 'Number of people', defaultValue: 4, min: 1, required: true },
    ],
    loadProcessor: () =>
      loadBusinessEngine().then((m) => async (ctx) =>
        m.splitBusinessExpense(ctx.getNumber('total', 0), ctx.getNumber('people', 1), ctx.getNumber('tax', 0))
      ),
  },
  {
    id: 'business-profit-margin',
    title: 'Profit Margin Calculator',
    description: 'Find net profit, gross margin %, and equivalent markup % instantly.',
    category: 'business',
    icon: 'TrendingUp',
    acceptedMimeTypes: [],
    keywords: ['profit', 'margin', 'revenue', 'cost', 'pricing'],
    outputType: 'text',
    actionLabel: 'Calculate Margin',
    inputs: [
      { id: 'cost', type: 'number', label: 'Cost price', defaultValue: 60, required: true },
      { id: 'revenue', type: 'number', label: 'Selling price', defaultValue: 100, required: true },
    ],
    loadProcessor: () =>
      loadBusinessEngine().then((m) => async (ctx) =>
        m.calculateProfitMargin(ctx.getNumber('cost', 0), ctx.getNumber('revenue', 1))
      ),
  },
  {
    id: 'business-markup',
    title: 'Markup Calculator',
    description: 'Calculate the ideal selling price and resulting margin from cost + markup %.',
    category: 'business',
    icon: 'PieChart',
    acceptedMimeTypes: [],
    keywords: ['markup', 'price', 'retail', 'cost'],
    outputType: 'text',
    actionLabel: 'Calculate Price',
    inputs: [
      { id: 'cost', type: 'number', label: 'Unit cost', defaultValue: 50, required: true },
      { id: 'markup', type: 'slider', label: 'Markup %', min: 5, max: 300, step: 5, defaultValue: 40, unit: '%' },
    ],
    loadProcessor: () =>
      loadBusinessEngine().then((m) => async (ctx) =>
        m.calculateMarkupPrice(ctx.getNumber('cost', 0), ctx.getNumber('markup', 40))
      ),
  },
  {
    id: 'business-breakeven',
    title: 'Break-even Calculator',
    description: 'See how many units you need to sell to cover fixed and variable costs.',
    category: 'business',
    icon: 'Target',
    acceptedMimeTypes: [],
    keywords: ['break-even', 'breakeven', 'units', 'fixed cost', 'startup'],
    outputType: 'text',
    actionLabel: 'Find Break-even',
    inputs: [
      { id: 'fixed', type: 'number', label: 'Fixed costs', defaultValue: 5000, required: true },
      { id: 'price', type: 'number', label: 'Price per unit', defaultValue: 50, required: true },
      { id: 'variable', type: 'number', label: 'Variable cost per unit', defaultValue: 20, required: true },
    ],
    loadProcessor: () =>
      loadBusinessEngine().then((m) => async (ctx) =>
        m.calculateBreakEven(ctx.getNumber('fixed', 0), ctx.getNumber('price', 1), ctx.getNumber('variable', 0))
      ),
  },
];
