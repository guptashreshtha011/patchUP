import type { UnitCategory } from '../engines/calculatorEngine';
import type { ToolIconName, UtilityTool } from '../types/tool';

const loadCalcEngine = () => import('../engines/calculatorEngine');
const loadQrEngine = () => import('../engines/qrEngine');

const UNIT_CONVERTER_TOOLS: Array<{
  id: string;
  title: string;
  category: UnitCategory;
  icon: ToolIconName;
  options: Array<{ label: string; value: string }>;
  defaultFrom: string;
  defaultTo: string;
}> = [
  {
    id: 'unit-length',
    title: 'Length Converter',
    category: 'length',
    icon: 'Ruler',
    defaultFrom: 'km',
    defaultTo: 'mi',
    options: [
      { label: 'mm', value: 'mm' },
      { label: 'cm', value: 'cm' },
      { label: 'm', value: 'm' },
      { label: 'km', value: 'km' },
      { label: 'in', value: 'in' },
      { label: 'ft', value: 'ft' },
      { label: 'yd', value: 'yd' },
      { label: 'mi', value: 'mi' },
    ],
  },
  {
    id: 'unit-weight',
    title: 'Weight Converter',
    category: 'weight',
    icon: 'Scale',
    defaultFrom: 'kg',
    defaultTo: 'lb',
    options: [
      { label: 'mg', value: 'mg' },
      { label: 'g', value: 'g' },
      { label: 'kg', value: 'kg' },
      { label: 't', value: 't' },
      { label: 'oz', value: 'oz' },
      { label: 'lb', value: 'lb' },
    ],
  },
  {
    id: 'unit-temp',
    title: 'Temperature Converter',
    category: 'temp',
    icon: 'Thermometer',
    defaultFrom: 'c',
    defaultTo: 'f',
    options: [
      { label: 'Celsius (°C)', value: 'c' },
      { label: 'Fahrenheit (°F)', value: 'f' },
      { label: 'Kelvin (K)', value: 'k' },
    ],
  },
  {
    id: 'unit-area',
    title: 'Area Converter',
    category: 'area',
    icon: 'Maximize2',
    defaultFrom: 'm2',
    defaultTo: 'ft2',
    options: [
      { label: 'mm²', value: 'mm2' },
      { label: 'cm²', value: 'cm2' },
      { label: 'm²', value: 'm2' },
      { label: 'km²', value: 'km2' },
      { label: 'sq ft', value: 'ft2' },
      { label: 'sq yd', value: 'yd2' },
      { label: 'Acres', value: 'acre' },
      { label: 'Hectares', value: 'ha' },
    ],
  },
  {
    id: 'unit-data',
    title: 'Data Size Converter',
    category: 'data',
    icon: 'HardDrive',
    defaultFrom: 'GB',
    defaultTo: 'MB',
    options: [
      { label: 'Bytes (B)', value: 'B' },
      { label: 'KB', value: 'KB' },
      { label: 'MB', value: 'MB' },
      { label: 'GB', value: 'GB' },
      { label: 'TB', value: 'TB' },
      { label: 'Kb', value: 'Kb' },
      { label: 'Mb', value: 'Mb' },
    ],
  },
  {
    id: 'unit-speed',
    title: 'Speed Converter',
    category: 'speed',
    icon: 'Gauge',
    defaultFrom: 'kmh',
    defaultTo: 'mph',
    options: [
      { label: 'm/s', value: 'mps' },
      { label: 'km/h', value: 'kmh' },
      { label: 'mph', value: 'mph' },
      { label: 'knots', value: 'kn' },
    ],
  },
  {
    id: 'unit-time',
    title: 'Time Unit Converter',
    category: 'time',
    icon: 'Timer',
    defaultFrom: 'h',
    defaultTo: 'min',
    options: [
      { label: 'Milliseconds', value: 'ms' },
      { label: 'Seconds', value: 's' },
      { label: 'Minutes', value: 'min' },
      { label: 'Hours', value: 'h' },
      { label: 'Days', value: 'd' },
      { label: 'Weeks', value: 'wk' },
    ],
  },
];

export const calculatorTools: UtilityTool[] = [
  {
    id: 'nfc-studio',
    title: 'NFC Studio',
    description: 'Read, inspect, write, clone & erase NFC tags offline with UPI, Wi-Fi & vCard presets.',
    category: 'calculators',
    icon: 'Wifi',
    acceptedMimeTypes: [],
    keywords: ['nfc', 'tag', 'rfid', 'tap', 'ndef', 'vcard', 'upi', 'wifi', 'ntag', 'clone'],
    popular: true,
    outputType: 'text',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the interactive NFC Studio above.');
    },
    customComponent: () => import('../components/interactive/NfcStudio'),
  },
  {
    id: 'qr-scanner',
    title: 'QR Code Scanner',
    description: 'Scan QR codes live with your camera or from any saved gallery screenshot.',
    category: 'calculators',
    icon: 'QrCode',
    acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    keywords: ['qr', 'scan', 'scanner', 'camera', 'barcode', 'wifi', 'link'],
    popular: true,
    outputType: 'text',
    inputs: [],
    loadProcessor: async () => async () => {
      throw new Error('Use the live scanner above.');
    },
    customComponent: () => import('../components/interactive/QrScannerTool'),
  },
  // Everyday QR Code Generators
  {
    id: 'qr-url',
    title: 'QR Code Generator',
    description: 'Create custom-colored QR codes for links, text, or promos offline.',
    category: 'calculators',
    icon: 'QrCode',
    acceptedMimeTypes: ['text/plain'],
    keywords: ['qr', 'url', 'link', 'text', 'barcode', 'scan'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Generate QR',
    inputs: [
      { id: 'url', type: 'text', label: 'URL or text', placeholder: 'https://example.com', defaultValue: 'https://patchup.tools', required: true },
      { id: 'size', type: 'slider', label: 'Size', min: 192, max: 1024, step: 32, defaultValue: 512, unit: 'px' },
      { id: 'dark', type: 'color', label: 'Foreground', defaultValue: '#000000' },
      { id: 'light', type: 'color', label: 'Background', defaultValue: '#ffffff' },
    ],
    loadProcessor: () =>
      loadQrEngine().then((m) => (ctx) =>
        m.generateQrCode({
          payload: ctx.getString('url'),
          size: ctx.getNumber('size', 512),
          darkColor: ctx.getString('dark', '#000000'),
          lightColor: ctx.getString('light', '#ffffff'),
          filename: 'patchup-qr.png',
        })
      ),
  },
  {
    id: 'qr-wifi',
    title: 'Wi-Fi QR Code',
    description: 'Let guests scan a QR code to join your Wi-Fi without typing passwords.',
    category: 'calculators',
    icon: 'Wifi',
    acceptedMimeTypes: [],
    keywords: ['wifi', 'qr', 'network', 'guest', 'password'],
    popular: true,
    outputType: 'preview',
    actionLabel: 'Create Wi-Fi QR',
    inputs: [
      { id: 'ssid', type: 'text', label: 'Network name (SSID)', required: true },
      { id: 'password', type: 'text', label: 'Password', placeholder: 'Blank for open Wi-Fi' },
      {
        id: 'encryption',
        type: 'select',
        label: 'Security',
        defaultValue: 'WPA',
        options: [
          { label: 'WPA / WPA2 / WPA3', value: 'WPA' },
          { label: 'WEP', value: 'WEP' },
          { label: 'Open', value: 'nopass' },
        ],
      },
      { id: 'hidden', type: 'toggle', label: 'Hidden network', defaultValue: false },
    ],
    loadProcessor: () =>
      loadQrEngine().then((m) => (ctx) => {
        const enc = ctx.getString('encryption', 'WPA');
        const encryption = enc === 'WEP' || enc === 'nopass' ? enc : 'WPA';
        return m.generateQrCode({
          payload: m.buildWifiQrPayload(ctx.getString('ssid'), ctx.getString('password'), encryption, ctx.getBoolean('hidden', false)),
          size: 512,
          filename: 'wifi-qr.png',
        });
      }),
  },
  {
    id: 'qr-vcard',
    title: 'Contact vCard QR',
    description: 'Share your name, phone, email & website as a scannable contact card.',
    category: 'calculators',
    icon: 'Contact',
    acceptedMimeTypes: [],
    keywords: ['vcard', 'contact', 'business card', 'qr'],
    outputType: 'preview',
    actionLabel: 'Create Contact QR',
    inputs: [
      { id: 'name', type: 'text', label: 'Full name', required: true },
      { id: 'phone', type: 'text', label: 'Phone' },
      { id: 'email', type: 'text', label: 'Email' },
      { id: 'org', type: 'text', label: 'Company' },
      { id: 'url', type: 'text', label: 'Website' },
    ],
    loadProcessor: () =>
      loadQrEngine().then((m) => (ctx) =>
        m.generateQrCode({
          payload: m.buildVCardPayload({
            name: ctx.getString('name'),
            phone: ctx.getString('phone'),
            email: ctx.getString('email'),
            org: ctx.getString('org'),
            url: ctx.getString('url'),
          }),
          size: 512,
          filename: 'contact-qr.png',
        })
      ),
  },
  {
    id: 'qr-email',
    title: 'Email Draft QR',
    description: 'Pre-fill a recipient, subject, and body into a scannable mailto QR.',
    category: 'calculators',
    icon: 'Mail',
    acceptedMimeTypes: [],
    keywords: ['email', 'mailto', 'qr'],
    outputType: 'preview',
    actionLabel: 'Create Email QR',
    inputs: [
      { id: 'to', type: 'text', label: 'Recipient', required: true },
      { id: 'subject', type: 'text', label: 'Subject' },
      { id: 'body', type: 'textarea', label: 'Message', rows: 3 },
    ],
    loadProcessor: () =>
      loadQrEngine().then((m) => (ctx) =>
        m.generateQrCode({
          payload: m.buildEmailQrPayload(ctx.getString('to'), ctx.getString('subject'), ctx.getString('body')),
          size: 384,
          filename: 'email-qr.png',
        })
      ),
  },
  {
    id: 'qr-phone',
    title: 'Phone Call QR',
    description: 'Create a tap-to-dial QR code for flyers, menus, or cards.',
    category: 'calculators',
    icon: 'Phone',
    acceptedMimeTypes: [],
    keywords: ['phone', 'call', 'tel', 'qr'],
    outputType: 'preview',
    actionLabel: 'Create Phone QR',
    inputs: [{ id: 'phone', type: 'text', label: 'Phone number', placeholder: '+1 555 010 9999', required: true }],
    loadProcessor: () =>
      loadQrEngine().then((m) => (ctx) =>
        m.generateQrCode({
          payload: `tel:${ctx.getString('phone').replace(/\s+/g, '')}`,
          size: 384,
          filename: 'phone-qr.png',
        })
      ),
  },
  // Calculators & Unit Converters
  {
    id: 'calc-scientific',
    title: 'Scientific Calculator',
    description: 'Evaluate math formulas with sin, cos, sqrt, log, ^, pi & e offline.',
    category: 'calculators',
    icon: 'Calculator',
    acceptedMimeTypes: [],
    keywords: ['math', 'scientific', 'expression', 'formula'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Calculate',
    inputs: [
      { id: 'expr', type: 'text', label: 'Expression', defaultValue: 'sqrt(144) + sin(pi/2) * 5^2', required: true },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) => m.evaluateScientificExpression(ctx.getString('expr'))),
  },
  {
    id: 'calc-aspect-ratio',
    title: 'Aspect Ratio Calculator',
    description: 'Simplify image/video ratios and calculate exact scaled dimensions.',
    category: 'calculators',
    icon: 'Maximize2',
    acceptedMimeTypes: [],
    keywords: ['aspect', 'ratio', 'resolution', 'scale', 'video', 'image'],
    outputType: 'text',
    actionLabel: 'Calculate Ratio',
    inputs: [
      { id: 'width', type: 'number', label: 'Original width', defaultValue: 1920, unit: 'px', required: true },
      { id: 'height', type: 'number', label: 'Original height', defaultValue: 1080, unit: 'px', required: true },
      { id: 'targetWidth', type: 'number', label: 'Scale to width (optional)', placeholder: 'e.g. 1280', unit: 'px' },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.calculateAspectRatio(ctx.getNumber('width', 1920), ctx.getNumber('height', 1080), ctx.getNumber('targetWidth', 0))
      ),
  },
  {
    id: 'calc-compound-interest',
    title: 'Compound Interest',
    description: 'Project savings growth with compounding frequency and total interest.',
    category: 'calculators',
    icon: 'TrendingUp',
    acceptedMimeTypes: [],
    keywords: ['compound', 'interest', 'savings', 'investment', 'finance'],
    outputType: 'text',
    actionLabel: 'Calculate Growth',
    inputs: [
      { id: 'principal', type: 'number', label: 'Starting amount', defaultValue: 10000, required: true },
      { id: 'rate', type: 'number', label: 'Annual interest rate', defaultValue: 7, step: 0.1, unit: '%', required: true },
      { id: 'years', type: 'number', label: 'Years', defaultValue: 10, required: true },
      {
        id: 'frequency',
        type: 'select',
        label: 'Compounded',
        defaultValue: '12',
        options: [
          { label: 'Monthly (12/yr)', value: '12' },
          { label: 'Quarterly (4/yr)', value: '4' },
          { label: 'Yearly (1/yr)', value: '1' },
        ],
      },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.calculateCompoundInterest(ctx.getNumber('principal', 0), ctx.getNumber('rate', 0), ctx.getNumber('years', 1), ctx.getNumber('frequency', 12))
      ),
  },
  ...UNIT_CONVERTER_TOOLS.map((u): UtilityTool => ({
    id: u.id,
    title: u.title,
    description: `Convert between common ${u.category} units instantaneously offline.`,
    category: 'calculators',
    icon: u.icon,
    acceptedMimeTypes: [],
    keywords: ['unit', 'convert', u.category],
    outputType: 'text',
    actionLabel: 'Convert',
    inputs: [
      { id: 'value', type: 'number', label: 'Value', defaultValue: 1, required: true },
      { id: 'from', type: 'select', label: 'From', defaultValue: u.defaultFrom, options: u.options },
      { id: 'to', type: 'select', label: 'To', defaultValue: u.defaultTo, options: u.options },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.convertUnits(u.category, ctx.getNumber('value', 0), ctx.getString('from', u.defaultFrom), ctx.getString('to', u.defaultTo))
      ),
  })),
  {
    id: 'calc-percentage',
    title: 'Percentage Calculator',
    description: 'Compute X% of Y, percent share, or percentage increase/decrease.',
    category: 'calculators',
    icon: 'Percent',
    acceptedMimeTypes: [],
    keywords: ['percent', 'discount', 'ratio', 'change'],
    outputType: 'text',
    actionLabel: 'Calculate %',
    inputs: [
      {
        id: 'mode',
        type: 'select',
        label: 'Calculation',
        defaultValue: 'percentOf',
        options: [
          { label: 'What is A% of B?', value: 'percentOf' },
          { label: 'A is what % of B?', value: 'whatPercent' },
          { label: '% change from A to B', value: 'change' },
        ],
      },
      { id: 'a', type: 'number', label: 'Value A', defaultValue: 20, required: true },
      { id: 'b', type: 'number', label: 'Value B', defaultValue: 250, required: true },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) => {
        const modeRaw = ctx.getString('mode', 'percentOf');
        const mode = modeRaw === 'whatPercent' || modeRaw === 'change' ? modeRaw : 'percentOf';
        return m.calculatePercentage(mode, ctx.getNumber('a', 0), ctx.getNumber('b', 0));
      }),
  },
  {
    id: 'calc-bmi',
    title: 'BMI Calculator',
    description: 'Calculate Body Mass Index and healthy weight range locally.',
    category: 'calculators',
    icon: 'HeartPulse',
    acceptedMimeTypes: [],
    keywords: ['bmi', 'health', 'weight', 'height'],
    outputType: 'text',
    actionLabel: 'Compute BMI',
    inputs: [
      { id: 'weight', type: 'number', label: 'Weight', defaultValue: 70, unit: 'kg', required: true },
      { id: 'height', type: 'number', label: 'Height', defaultValue: 175, unit: 'cm', required: true },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.calculateBmi(ctx.getNumber('weight', 70), ctx.getNumber('height', 175))
      ),
  },
  {
    id: 'calc-emi',
    title: 'EMI / Loan Calculator',
    description: 'Calculate monthly loan EMI, total interest, and total repayment.',
    category: 'calculators',
    icon: 'Landmark',
    acceptedMimeTypes: [],
    keywords: ['emi', 'loan', 'mortgage', 'interest', 'finance'],
    outputType: 'text',
    actionLabel: 'Calculate EMI',
    inputs: [
      { id: 'principal', type: 'number', label: 'Loan amount', defaultValue: 500000, required: true },
      { id: 'rate', type: 'number', label: 'Annual interest rate', defaultValue: 8.5, step: 0.1, unit: '%', required: true },
      { id: 'months', type: 'number', label: 'Tenure', defaultValue: 60, unit: 'months', required: true },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.calculateEmi(ctx.getNumber('principal', 0), ctx.getNumber('rate', 0), ctx.getNumber('months', 1))
      ),
  },
  {
    id: 'calc-age',
    title: 'Age & Birthday Calculator',
    description: 'Compute exact age and countdown days to your next birthday.',
    category: 'calculators',
    icon: 'Calendar',
    acceptedMimeTypes: [],
    keywords: ['age', 'birthday', 'date', 'years'],
    outputType: 'text',
    actionLabel: 'Calculate Age',
    inputs: [{ id: 'birth', type: 'text', label: 'Birth date (YYYY-MM-DD)', defaultValue: '2000-01-01', required: true }],
    loadProcessor: () => loadCalcEngine().then((m) => async (ctx) => m.calculateAge(ctx.getString('birth'))),
  },
  {
    id: 'calc-tip-split',
    title: 'Tip & Bill Splitter',
    description: 'Split restaurant bills and tips evenly across any group.',
    category: 'calculators',
    icon: 'Receipt',
    acceptedMimeTypes: [],
    keywords: ['tip', 'bill', 'split', 'restaurant', 'dinner'],
    outputType: 'text',
    actionLabel: 'Split Bill',
    inputs: [
      { id: 'bill', type: 'number', label: 'Total bill', defaultValue: 120, required: true },
      { id: 'tip', type: 'slider', label: 'Tip percentage', min: 0, max: 35, defaultValue: 15, unit: '%' },
      { id: 'people', type: 'number', label: 'People', defaultValue: 4, min: 1, required: true },
    ],
    loadProcessor: () =>
      loadCalcEngine().then((m) => async (ctx) =>
        m.calculateTipSplit(ctx.getNumber('bill', 0), ctx.getNumber('tip', 15), ctx.getNumber('people', 1))
      ),
  },
];
