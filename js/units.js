// Unit parsing & formatting. All internal dimensions are stored in inches.
(function (root) {
  const CAB = (root.CAB = root.CAB || {});
  const MM = 25.4;

  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  // 23.71875 -> "23 23/32" at denominator 32
  function fraction(x, denom) {
    const neg = x < 0;
    const n = Math.round(Math.abs(x) * denom);
    const whole = Math.floor(n / denom);
    const num = n - whole * denom;
    let s;
    if (num === 0) s = String(whole);
    else {
      const g = gcd(num, denom);
      const fr = `${num / g}/${denom / g}`;
      s = whole ? `${whole} ${fr}` : fr;
    }
    return (neg && n !== 0 ? '-' : '') + s;
  }

  // Display formatting. precision: 16 | 32 | 64 (fraction denominators) or 0 (decimal)
  function format(inches, units, precision) {
    if (inches == null || !isFinite(inches)) return '—';
    if (units === 'mm') {
      const mm = Math.round(inches * MM * 10) / 10;
      return String(mm);
    }
    if (!precision) return String(Math.round(inches * 1000) / 1000);
    return fraction(inches, precision);
  }

  // Formatting for editable inputs: lossless where possible.
  function formatInput(inches, units) {
    if (inches == null || !isFinite(inches)) return '';
    if (units === 'mm') return String(Math.round(inches * MM * 100) / 100);
    const n = inches * 64;
    if (Math.abs(n - Math.round(n)) < 1e-6) return fraction(inches, 64);
    return String(Math.round(inches * 10000) / 10000);
  }

  // Accepts: 34.5, 34 1/2, 34-1/2, 1/2, 23/32", 18mm, 1.8cm, 12in
  // Plain numbers are read in the current display units.
  function parse(input, units) {
    if (typeof input === 'number') return units === 'mm' ? input / MM : input;
    let s = String(input).trim().toLowerCase();
    if (!s) return NaN;
    let factor = units === 'mm' ? 1 / MM : 1;
    let m;
    if ((m = s.match(/^(.*?)\s*mm$/))) { s = m[1]; factor = 1 / MM; }
    else if ((m = s.match(/^(.*?)\s*cm$/))) { s = m[1]; factor = 10 / MM; }
    else if ((m = s.match(/^(.*?)\s*("|″|in|inch|inches)$/))) { s = m[1]; factor = 1; }
    s = s.trim();
    let v = NaN;
    if ((m = s.match(/^-?(\d+\.?\d*|\.\d+)$/))) v = parseFloat(s);
    else if ((m = s.match(/^(\d+)\s*(?:-|\s)\s*(\d+)\s*\/\s*(\d+)$/)))
      v = +m[1] + +m[2] / +m[3];
    else if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) v = +m[1] / +m[2];
    if (!isFinite(v)) return NaN;
    return v * factor;
  }

  CAB.units = { MM, format, formatInput, parse, fraction };
})(typeof window !== 'undefined' ? window : globalThis);
