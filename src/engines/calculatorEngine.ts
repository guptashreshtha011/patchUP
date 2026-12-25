import type { ToolResult } from '../types/tool';

export type UnitCategory = 'length' | 'weight' | 'temp' | 'area' | 'data' | 'speed' | 'time';

interface UnitFactor {
  label: string;
  toBase: number;
}

export const UNIT_FACTORS: Record<Exclude<UnitCategory, 'temp'>, Record<string, UnitFactor>> = {
  length: {
    mm: { label: 'Millimeters (mm)', toBase: 0.001 },
    cm: { label: 'Centimeters (cm)', toBase: 0.01 },
    m: { label: 'Meters (m)', toBase: 1 },
    km: { label: 'Kilometers (km)', toBase: 1000 },
    in: { label: 'Inches (in)', toBase: 0.0254 },
    ft: { label: 'Feet (ft)', toBase: 0.3048 },
    yd: { label: 'Yards (yd)', toBase: 0.9144 },
    mi: { label: 'Miles (mi)', toBase: 1609.344 },
  },
  weight: {
    mg: { label: 'Milligrams (mg)', toBase: 0.000001 },
    g: { label: 'Grams (g)', toBase: 0.001 },
    kg: { label: 'Kilograms (kg)', toBase: 1 },
    t: { label: 'Metric Tons (t)', toBase: 1000 },
    oz: { label: 'Ounces (oz)', toBase: 0.028349523125 },
    lb: { label: 'Pounds (lb)', toBase: 0.45359237 },
  },
  data: {
    B: { label: 'Bytes (B)', toBase: 1 },
    KB: { label: 'Kilobytes (KB)', toBase: 1024 },
    MB: { label: 'Megabytes (MB)', toBase: 1024 ** 2 },
    GB: { label: 'Gigabytes (GB)', toBase: 1024 ** 3 },
    TB: { label: 'Terabytes (TB)', toBase: 1024 ** 4 },
    Kb: { label: 'Kilobits (Kb)', toBase: 128 },
    Mb: { label: 'Megabits (Mb)', toBase: 128 * 1024 },
  },
  speed: {
    mps: { label: 'm/s', toBase: 1 },
    kmh: { label: 'km/h', toBase: 1 / 3.6 },
    mph: { label: 'mph', toBase: 0.44704 },
    kn: { label: 'knots', toBase: 0.514444 },
  },
  time: {
    ms: { label: 'Milliseconds', toBase: 0.001 },
    s: { label: 'Seconds', toBase: 1 },
    min: { label: 'Minutes', toBase: 60 },
    h: { label: 'Hours', toBase: 3600 },
    d: { label: 'Days', toBase: 86400 },
    wk: { label: 'Weeks', toBase: 604800 },
  },
  area: {
    mm2: { label: 'mm²', toBase: 0.000001 },
    cm2: { label: 'cm²', toBase: 0.0001 },
    m2: { label: 'm²', toBase: 1 },
    km2: { label: 'km²', toBase: 1_000_000 },
    ft2: { label: 'sq ft', toBase: 0.09290304 },
    yd2: { label: 'sq yd', toBase: 0.83612736 },
    acre: { label: 'Acres', toBase: 4046.8564224 },
    ha: { label: 'Hectares', toBase: 10000 },
  },
};

export function convertUnits(
  category: UnitCategory,
  value: number,
  from: string,
  to: string
): ToolResult {
  if (category === 'temp') {
    const celsius =
      from === 'c'
        ? value
        : from === 'f'
          ? ((value - 32) * 5) / 9
          : value - 273.15;
    const output =
      to === 'c'
        ? celsius
        : to === 'f'
          ? (celsius * 9) / 5 + 32
          : celsius + 273.15;

    return {
      type: 'text',
      text: `${value}°${from.toUpperCase()} = ${Number(output.toFixed(4))}°${to.toUpperCase()}`,
      meta: [
        { label: 'Celsius', value: `${celsius.toFixed(2)}°C` },
        { label: 'Fahrenheit', value: `${((celsius * 9) / 5 + 32).toFixed(2)}°F` },
        { label: 'Kelvin', value: `${(celsius + 273.15).toFixed(2)} K` },
      ],
    };
  }

  const table = UNIT_FACTORS[category];
  const fromUnit = table[from];
  const toUnit = table[to];
  if (!fromUnit || !toUnit) {
    throw new Error('Unsupported unit selection.');
  }

  const base = value * fromUnit.toBase;
  const converted = base / toUnit.toBase;
  const formatted =
    Math.abs(converted) >= 0.0001 && Math.abs(converted) < 1e9
      ? Number(converted.toFixed(6)).toString()
      : converted.toExponential(4);

  return {
    type: 'text',
    text: `${value} ${from} = ${formatted} ${to}`,
    meta: [
      { label: 'From', value: `${value} ${from}` },
      { label: 'To', value: `${formatted} ${to}` },
    ],
  };
}

export function calculatePercentage(
  mode: 'percentOf' | 'whatPercent' | 'change',
  a: number,
  b: number
): ToolResult {
  if (mode === 'percentOf') {
    const val = (a / 100) * b;
    return {
      type: 'text',
      text: `${a}% of ${b} = ${Number(val.toFixed(4))}`,
      meta: [{ label: 'Result', value: String(Number(val.toFixed(4))) }],
    };
  }
  if (mode === 'whatPercent') {
    if (b === 0) throw new Error('Base value cannot be 0.');
    const pct = (a / b) * 100;
    return {
      type: 'text',
      text: `${a} is ${pct.toFixed(2)}% of ${b}`,
      meta: [{ label: 'Percentage', value: `${pct.toFixed(2)}%` }],
    };
  }
  if (a === 0) throw new Error('Original value cannot be 0.');
  const diff = b - a;
  const pct = (diff / a) * 100;
  return {
    type: 'text',
    text: `Change from ${a} to ${b}: ${diff >= 0 ? '+' : ''}${Number(diff.toFixed(4))} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
    meta: [
      { label: 'Delta', value: `${diff >= 0 ? '+' : ''}${Number(diff.toFixed(2))}` },
      { label: 'Percent', value: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` },
    ],
  };
}

export function calculateBmi(weightKg: number, heightCm: number): ToolResult {
  if (weightKg <= 0 || heightCm <= 0) {
    throw new Error('Weight and height must be positive numbers.');
  }
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  const category =
    bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
  const minIdeal = (18.5 * heightM * heightM).toFixed(1);
  const maxIdeal = (24.9 * heightM * heightM).toFixed(1);

  return {
    type: 'text',
    text: `BMI: ${bmi.toFixed(1)} (${category})\nHealthy weight range for ${heightCm} cm: ${minIdeal} – ${maxIdeal} kg`,
    meta: [
      { label: 'BMI', value: bmi.toFixed(1) },
      { label: 'Category', value: category },
      { label: 'Healthy Min', value: `${minIdeal} kg` },
      { label: 'Healthy Max', value: `${maxIdeal} kg` },
    ],
  };
}

export function calculateEmi(principal: number, annualRate: number, months: number): ToolResult {
  if (principal <= 0 || months <= 0) {
    throw new Error('Principal and tenure must be positive.');
  }
  const r = annualRate / 12 / 100;
  const emi =
    r === 0
      ? principal / months
      : (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  const totalPayment = emi * months;
  const totalInterest = totalPayment - principal;

  return {
    type: 'text',
    text: [
      `Monthly EMI: ${emi.toFixed(2)}`,
      `Total Interest: ${totalInterest.toFixed(2)}`,
      `Total Payment: ${totalPayment.toFixed(2)}`,
    ].join('\n'),
    meta: [
      { label: 'EMI / mo', value: emi.toFixed(0) },
      { label: 'Interest', value: totalInterest.toFixed(0) },
      { label: 'Total', value: totalPayment.toFixed(0) },
      { label: 'Months', value: String(Math.round(months)) },
    ],
  };
}

export function calculateAge(birthDateStr: string): ToolResult {
  const birth = new Date(birthDateStr);
  if (Number.isNaN(birth.getTime())) {
    throw new Error('Enter a valid date (YYYY-MM-DD).');
  }
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  let months = now.getMonth() - birth.getMonth();
  let days = now.getDate() - birth.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalDays = Math.floor((now.getTime() - birth.getTime()) / 86400000);
  const nextBday = new Date(now.getFullYear(), birth.getMonth(), birth.getDate());
  if (nextBday < now) nextBday.setFullYear(now.getFullYear() + 1);
  const daysUntilNext = Math.ceil((nextBday.getTime() - now.getTime()) / 86400000);

  return {
    type: 'text',
    text: `Age: ${years} years, ${months} months, ${days} days\nTotal days lived: ${totalDays.toLocaleString()}\nNext birthday in: ${daysUntilNext} days`,
    meta: [
      { label: 'Years', value: String(years) },
      { label: 'Months', value: String(months) },
      { label: 'Days', value: String(days) },
      { label: 'Next B-day', value: `${daysUntilNext}d` },
    ],
  };
}

export function calculateTipSplit(bill: number, tipPercent: number, people: number): ToolResult {
  if (bill < 0 || people <= 0) {
    throw new Error('Bill must be non-negative and people at least 1.');
  }
  const tip = bill * (tipPercent / 100);
  const total = bill + tip;
  const perPerson = total / people;
  const tipPerPerson = tip / people;

  return {
    type: 'text',
    text: [
      `Bill: ${bill.toFixed(2)}`,
      `Tip (${tipPercent}%): ${tip.toFixed(2)}`,
      `Total: ${total.toFixed(2)}`,
      `Per Person (${people}): ${perPerson.toFixed(2)} (tip ${tipPerPerson.toFixed(2)})`,
    ].join('\n'),
    meta: [
      { label: 'Tip', value: tip.toFixed(2) },
      { label: 'Total', value: total.toFixed(2) },
      { label: 'Each', value: perPerson.toFixed(2) },
    ],
  };
}

/**
 * Safe recursive-descent math expression evaluator (no eval / new Function).
 * Supports +, -, *, /, ^, %, parentheses, pi, e, sin, cos, tan, sqrt, abs, ln, log.
 */
export function evaluateScientificExpression(expression: string): ToolResult {
  const cleaned = expression.trim();
  if (!cleaned) {
    throw new Error('Enter a mathematical expression.');
  }

  let pos = 0;
  const peek = () => cleaned[pos] ?? '';
  const skipWs = () => {
    while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos++;
  };

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const ch = peek();
      if (ch === '+') {
        pos++;
        left += parseTerm();
      } else if (ch === '-') {
        pos++;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const ch = peek();
      if (ch === '*') {
        pos++;
        left *= parsePower();
      } else if (ch === '/') {
        pos++;
        const rhs = parsePower();
        if (rhs === 0) throw new Error('Division by zero.');
        left /= rhs;
      } else if (ch === '%') {
        pos++;
        left %= parsePower();
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (peek() === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (peek() === '+') {
      pos++;
      return parseUnary();
    }
    if (peek() === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (peek() === '(') {
      pos++;
      const val = parseExpression();
      skipWs();
      if (peek() !== ')') throw new Error('Missing closing parenthesis.');
      pos++;
      return val;
    }

    const numMatch = cleaned.slice(pos).match(/^(\d+(\.\d+)?|\.\d+)/);
    if (numMatch) {
      pos += numMatch[0].length;
      return Number(numMatch[0]);
    }

    const identMatch = cleaned.slice(pos).match(/^[a-zA-Z]+/);
    if (identMatch) {
      const name = identMatch[0].toLowerCase();
      pos += name.length;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;

      skipWs();
      if (peek() !== '(') throw new Error(`Expected "(" after function "${name}".`);
      pos++;
      const arg = parseExpression();
      skipWs();
      if (peek() !== ')') throw new Error(`Missing ")" for function "${name}".`);
      pos++;

      switch (name) {
        case 'sin':
          return Math.sin(arg);
        case 'cos':
          return Math.cos(arg);
        case 'tan':
          return Math.tan(arg);
        case 'sqrt':
          return Math.sqrt(arg);
        case 'abs':
          return Math.abs(arg);
        case 'ln':
          return Math.log(arg);
        case 'log':
          return Math.log10(arg);
        case 'ceil':
          return Math.ceil(arg);
        case 'floor':
          return Math.floor(arg);
        case 'round':
          return Math.round(arg);
        default:
          throw new Error(`Unknown function "${name}".`);
      }
    }

    throw new Error(`Unexpected token at position ${pos + 1}: "${peek()}"`);
  };

  const result = parseExpression();
  skipWs();
  if (pos < cleaned.length) {
    throw new Error(`Unexpected trailing input: "${cleaned.slice(pos)}"`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not a finite number.');
  }

  const formatted = Number(result.toPrecision(12)).toString();
  return {
    type: 'text',
    text: `${cleaned} = ${formatted}`,
    meta: [{ label: 'Result', value: formatted }],
  };
}

export function calculateAspectRatio(
  width: number,
  height: number,
  targetWidth?: number
): ToolResult {
  if (width <= 0 || height <= 0) {
    throw new Error('Width and height must be positive numbers.');
  }
  const w = Math.round(width);
  const h = Math.round(height);
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(w, h);
  const rw = w / divisor;
  const rh = h / divisor;
  const decimal = (w / h).toFixed(3);

  const lines = [`Aspect Ratio: ${rw}:${rh}`, `Decimal: ${decimal}:1`];
  const meta = [
    { label: 'Ratio', value: `${rw}:${rh}` },
    { label: 'Decimal', value: `${decimal}:1` },
  ];

  if (targetWidth && targetWidth > 0) {
    const scaledH = Math.round((targetWidth / w) * h);
    lines.push(`Scaled size for width ${targetWidth}px: ${targetWidth} × ${scaledH}px`);
    meta.push({ label: 'Scaled', value: `${targetWidth}×${scaledH}` });
  }

  return { type: 'text', text: lines.join('\n'), meta };
}

export function calculateCompoundInterest(
  principal: number,
  annualRate: number,
  years: number,
  compoundsPerYear = 12
): ToolResult {
  if (principal < 0 || years <= 0) {
    throw new Error('Enter a valid principal and number of years.');
  }
  const r = annualRate / 100;
  const n = Math.max(1, Math.round(compoundsPerYear));
  const finalAmount = principal * Math.pow(1 + r / n, n * years);
  const earned = finalAmount - principal;

  return {
    type: 'text',
    text: [
      `Principal: ${principal.toFixed(2)}`,
      `Interest Earned: ${earned.toFixed(2)}`,
      `Final Balance: ${finalAmount.toFixed(2)}`,
    ].join('\n'),
    meta: [
      { label: 'Balance', value: finalAmount.toFixed(0) },
      { label: 'Earned', value: earned.toFixed(0) },
      { label: 'Years', value: String(years) },
    ],
  };
}
