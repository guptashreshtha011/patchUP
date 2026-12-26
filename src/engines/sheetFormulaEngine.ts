/**
 * Offline, eval-free spreadsheet formula engine.
 * Supports SUM, AVERAGE/AVG, MIN, MAX, COUNT, COUNTA, IF, ROUND, ABS,
 * CONCAT, LEN, UPPER, LOWER, TODAY, cell references (A1), ranges (B2:B10),
 * and arithmetic (+, -, *, /, parentheses) with friendly error labels.
 */

export function colIndexToLetter(idx: number): string {
  let n = idx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export function letterToColIndex(letters: string): number {
  let res = 0;
  for (let i = 0; i < letters.length; i++) {
    res = res * 26 + (letters.charCodeAt(i) - 64);
  }
  return res - 1;
}

export function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  const c = letterToColIndex(m[1].toUpperCase());
  const r = parseInt(m[2], 10) - 1;
  if (r < 0 || c < 0) return null;
  return { r, c };
}

export function parseNumeric(raw: string): number | null {
  const cleaned = raw.replace(/[₹$€£,\s%]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuote = false;
  let current = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      inQuote = !inQuote;
      current += ch;
    } else if (!inQuote && ch === '(') {
      depth++;
      current += ch;
    } else if (!inQuote && ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (!inQuote && depth === 0 && ch === ',') {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') args.push(current.trim());
  return args;
}

function evalArithmeticExpr(expr: string): number {
  let pos = 0;
  const s = expr.replace(/\s+/g, '');

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) throw new Error('#Math');
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    if (s[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (s[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (s[pos] === '(') {
      pos++;
      const inner = parseExpr();
      if (s[pos] !== ')') throw new Error('#Err');
      pos++;
      return inner;
    }
    const start = pos;
    while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
    if (start === pos) throw new Error('#Err');
    const num = Number(s.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('#Math');
    return num;
  };

  const out = parseExpr();
  if (pos !== s.length || !Number.isFinite(out)) throw new Error('#Err');
  return out;
}

export function evaluateSheetCell(
  raw: string,
  rows: string[][],
  visited: Set<string>,
  r: number,
  c: number
): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('=')) return raw;

  const key = `${r}:${c}`;
  if (visited.has(key)) return '#Ref';
  visited.add(key);

  const evalInner = (expr: string): string => {
    const clean = expr.trim();
    if (!clean) return '';

    // Quoted string literal
    if (clean.startsWith('"') && clean.endsWith('"') && clean.length >= 2) {
      return clean.slice(1, -1);
    }

    // Cell reference
    const singleRef = parseCellRef(clean);
    if (singleRef) {
      if (singleRef.r >= rows.length || singleRef.c >= (rows[0]?.length ?? 0)) return '#Ref';
      return evaluateSheetCell(
        rows[singleRef.r]?.[singleRef.c] ?? '',
        rows,
        new Set(visited),
        singleRef.r,
        singleRef.c
      );
    }

    // Function call: NAME(args...)
    const fnMatch = /^([A-Z]+)\((.*)\)$/i.exec(clean);
    if (fnMatch) {
      const fn = fnMatch[1].toUpperCase();
      const rawArgs = splitTopLevelArgs(fnMatch[2]);

      const expandRangeStrings = (arg: string): string[] => {
        const parts = arg.split(':');
        if (parts.length === 2) {
          const a = parseCellRef(parts[0]);
          const b = parseCellRef(parts[1]);
          if (!a || !b) return [];
          const out: string[] = [];
          for (let rr = Math.min(a.r, b.r); rr <= Math.max(a.r, b.r); rr++) {
            for (let cc = Math.min(a.c, b.c); cc <= Math.max(a.c, b.c); cc++) {
              out.push(
                evaluateSheetCell(rows[rr]?.[cc] ?? '', rows, new Set(visited), rr, cc)
              );
            }
          }
          return out;
        }
        return [evalInner(arg)];
      };

      const collectNumbers = (): number[] => {
        const nums: number[] = [];
        for (const a of rawArgs) {
          for (const val of expandRangeStrings(a)) {
            const n = parseNumeric(val);
            if (n !== null) nums.push(n);
          }
        }
        return nums;
      };

      if (fn === 'TODAY') {
        return new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      }
      if (fn === 'SUM') {
        const nums = collectNumbers();
        return String(Number(nums.reduce((a, b) => a + b, 0).toFixed(4)));
      }
      if (fn === 'AVG' || fn === 'AVERAGE') {
        const nums = collectNumbers();
        if (nums.length === 0) return '0';
        return String(Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4)));
      }
      if (fn === 'MIN') {
        const nums = collectNumbers();
        return nums.length ? String(Math.min(...nums)) : '0';
      }
      if (fn === 'MAX') {
        const nums = collectNumbers();
        return nums.length ? String(Math.max(...nums)) : '0';
      }
      if (fn === 'COUNT') {
        return String(collectNumbers().length);
      }
      if (fn === 'COUNTA') {
        let count = 0;
        for (const a of rawArgs) {
          for (const val of expandRangeStrings(a)) {
            if (val.trim() !== '') count++;
          }
        }
        return String(count);
      }
      if (fn === 'ABS') {
        const n = parseNumeric(evalInner(rawArgs[0] ?? ''));
        return n === null ? '#Math' : String(Math.abs(n));
      }
      if (fn === 'ROUND') {
        const n = parseNumeric(evalInner(rawArgs[0] ?? ''));
        const digits = Math.max(0, Math.min(8, Math.round(parseNumeric(evalInner(rawArgs[1] ?? '0')) ?? 0)));
        return n === null ? '#Math' : String(Number(n.toFixed(digits)));
      }
      if (fn === 'CONCAT') {
        return rawArgs.map((a) => evalInner(a)).join('');
      }
      if (fn === 'LEN') {
        return String(evalInner(rawArgs[0] ?? '').length);
      }
      if (fn === 'UPPER') {
        return evalInner(rawArgs[0] ?? '').toUpperCase();
      }
      if (fn === 'LOWER') {
        return evalInner(rawArgs[0] ?? '').toLowerCase();
      }
      if (fn === 'IF') {
        const condRaw = rawArgs[0] ?? '';
        const trueVal = rawArgs[1] ?? '';
        const falseVal = rawArgs[2] ?? '';
        const cmpMatch = /^(.+?)(>=|<=|<>|!=|=|>|<)(.+)$/.exec(condRaw);
        let truthy = false;
        if (cmpMatch) {
          const leftStr = evalInner(cmpMatch[1]);
          const rightStr = evalInner(cmpMatch[3]);
          const op = cmpMatch[2];
          const ln = parseNumeric(leftStr);
          const rn = parseNumeric(rightStr);
          if (ln !== null && rn !== null) {
            if (op === '>') truthy = ln > rn;
            else if (op === '<') truthy = ln < rn;
            else if (op === '>=') truthy = ln >= rn;
            else if (op === '<=') truthy = ln <= rn;
            else if (op === '=') truthy = ln === rn;
            else truthy = ln !== rn;
          } else {
            if (op === '=') truthy = leftStr === rightStr;
            else if (op === '<>' || op === '!=') truthy = leftStr !== rightStr;
            else truthy = leftStr.localeCompare(rightStr) > 0;
          }
        } else {
          const v = evalInner(condRaw);
          truthy = Boolean(v && v !== '0' && v.toLowerCase() !== 'false');
        }
        return evalInner(truthy ? trueVal : falseVal);
      }
      return '#Err';
    }

    // Arithmetic expression with embedded cell refs / nested functions
    try {
      const substituted = clean.replace(/\b([A-Z]+)(\d+)\b/gi, (full) => {
        const ref = parseCellRef(full);
        if (!ref) return '0';
        if (ref.r >= rows.length || ref.c >= (rows[0]?.length ?? 0)) {
          throw new Error('#Ref');
        }
        const cellVal = evaluateSheetCell(
          rows[ref.r]?.[ref.c] ?? '',
          rows,
          new Set(visited),
          ref.r,
          ref.c
        );
        if (cellVal === '#Ref' || cellVal === '#Math' || cellVal === '#Err') {
          throw new Error(cellVal);
        }
        const n = parseNumeric(cellVal);
        return String(n ?? 0);
      });
      const val = evalArithmeticExpr(substituted);
      return String(Number(val.toFixed(4)));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '#Err';
      return msg.startsWith('#') ? msg : '#Err';
    }
  };

  return evalInner(trimmed.slice(1));
}
