/**
 * Fractional Indexing für die Ebenen-Reihenfolge.
 *
 * Jede Form trägt einen Sortierschlüssel (String). Zwischen zwei Schlüsseln lässt sich immer ein
 * neuer erzeugen, ohne andere Formen umzunummerieren – wichtig für Yjs, weil gleichzeitige
 * Änderungen dann nicht kollidieren. Gleiche Schlüssel (zwei Clients zur selben Zeit) werden über
 * die Form-ID aufgelöst.
 *
 * Algorithmus nach David Greenspan, „Implementing Fractional Indexing“ (Observable, 2020);
 * Schlüssel = ganzzahliger Teil variabler Länge + Nachkommastellen in Basis 62.
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const INTEGER_ZERO = "a0";
const SMALLEST_INTEGER = "A" + "0".repeat(26);

function digit(s: string, i: number): number {
  const d = DIGITS.indexOf(s.charAt(i));
  if (d < 0) throw new Error(`Ungültiger Index-Schlüssel: ${s}`);
  return d;
}

function integerLength(head: string): number {
  if (head >= "a" && head <= "z") return head.charCodeAt(0) - 97 + 2;
  if (head >= "A" && head <= "Z") return 90 - head.charCodeAt(0) + 2;
  throw new Error(`Ungültiger Index-Kopf: ${head}`);
}

function integerPart(key: string): string {
  const n = integerLength(key.charAt(0));
  if (n > key.length) throw new Error(`Ungültiger Index-Schlüssel: ${key}`);
  return key.slice(0, n);
}

export function isValidIndexKey(key: string): boolean {
  try {
    if (key === SMALLEST_INTEGER) return false;
    const int = integerPart(key);
    for (let i = 1; i < key.length; i++) digit(key, i);
    return !key.slice(int.length).endsWith("0");
  } catch {
    return false;
  }
}

function assertKey(key: string): void {
  if (!isValidIndexKey(key)) throw new Error(`Ungültiger Index-Schlüssel: ${key}`);
}

/** Nachkommastellen strikt zwischen a und b (b = null heißt „bis 1“). */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a.charAt(n) || "0") === b.charAt(n)) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = a ? digit(a, 0) : 0;
  const db = b !== null ? digit(b, 0) : BASE;
  if (db - da > 1) return DIGITS.charAt(Math.round((da + db) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS.charAt(da) + midpoint(a.slice(1), null);
}

function incrementInteger(x: string): string | null {
  const head = x.charAt(0);
  const digits = x.slice(1).split("");
  let carry = true;
  for (let i = digits.length - 1; carry && i >= 0; i--) {
    const d = DIGITS.indexOf(digits[i] ?? "") + 1;
    if (d === BASE) digits[i] = "0";
    else {
      digits[i] = DIGITS.charAt(d);
      carry = false;
    }
  }
  if (!carry) return head + digits.join("");
  if (head === "Z") return INTEGER_ZERO;
  if (head === "z") return null;
  const next = String.fromCharCode(head.charCodeAt(0) + 1);
  if (next > "a") digits.push("0");
  else digits.pop();
  return next + digits.join("");
}

function decrementInteger(x: string): string | null {
  const head = x.charAt(0);
  const digits = x.slice(1).split("");
  let borrow = true;
  for (let i = digits.length - 1; borrow && i >= 0; i--) {
    const d = DIGITS.indexOf(digits[i] ?? "") - 1;
    if (d === -1) digits[i] = DIGITS.charAt(BASE - 1);
    else {
      digits[i] = DIGITS.charAt(d);
      borrow = false;
    }
  }
  if (!borrow) return head + digits.join("");
  if (head === "a") return "Z" + DIGITS.charAt(BASE - 1);
  if (head === "A") return null;
  const next = String.fromCharCode(head.charCodeAt(0) - 1);
  if (next < "Z") digits.push(DIGITS.charAt(BASE - 1));
  else digits.pop();
  return next + digits.join("");
}

/** Schlüssel strikt zwischen a und b; null steht für „Anfang“ bzw. „Ende“. */
export function keyBetween(a: string | null, b: string | null): string {
  if (a !== null) assertKey(a);
  if (b !== null) assertKey(b);
  if (a !== null && b !== null && a >= b) throw new Error(`${a} ≥ ${b}`);

  if (a === null) {
    if (b === null) return INTEGER_ZERO;
    const ib = integerPart(b);
    const fb = b.slice(ib.length);
    if (ib === SMALLEST_INTEGER) return ib + midpoint("", fb);
    if (ib < b) return ib;
    const res = decrementInteger(ib);
    if (res === null) throw new Error("Index-Bereich erschöpft");
    return res;
  }

  const ia = integerPart(a);
  const fa = a.slice(ia.length);
  if (b === null) {
    const next = incrementInteger(ia);
    return next === null ? ia + midpoint(fa, null) : next;
  }

  const ib = integerPart(b);
  const fb = b.slice(ib.length);
  if (ia === ib) return ia + midpoint(fa, fb);
  const next = incrementInteger(ia);
  if (next === null) throw new Error("Index-Bereich erschöpft");
  if (next < b) return next;
  return ia + midpoint(fa, null);
}

/** n Schlüssel strikt zwischen a und b, aufsteigend und möglichst kurz. */
export function keysBetween(a: string | null, b: string | null, n: number): string[] {
  if (n <= 0) return [];
  if (n === 1) return [keyBetween(a, b)];
  if (b === null) {
    const keys: string[] = [];
    let prev = a;
    for (let i = 0; i < n; i++) {
      prev = keyBetween(prev, null);
      keys.push(prev);
    }
    return keys;
  }
  if (a === null) {
    const keys: string[] = [];
    let next: string = b;
    for (let i = 0; i < n; i++) {
      next = keyBetween(null, next);
      keys.push(next);
    }
    return keys.reverse();
  }
  const mid = Math.floor(n / 2);
  const c = keyBetween(a, b);
  return [...keysBetween(a, c, mid), c, ...keysBetween(c, b, n - mid - 1)];
}

/** Vergleich für die Zeichenreihenfolge: erst Schlüssel, bei Gleichstand die ID. */
export function compareIndex(
  a: { index: string; id: string },
  b: { index: string; id: string },
): number {
  if (a.index < b.index) return -1;
  if (a.index > b.index) return 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
