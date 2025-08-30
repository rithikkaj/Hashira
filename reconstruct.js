// // reconstruct.js
// // k-of-n secret reconstruction with up to 1 bad share.
// // Uses BigInt modular arithmetic with a very large prime P = 2^521 - 1.

// const fs = require("fs");

// // ----------------- Big prime (very large) -----------------
// // Use P = 2^521 - 1 (a Mersenne-type prime for p=521). This is huge and safely > any 20-30 digit value.
// const P = (1n << 521n) - 1n;

// // ----------------- modular integer helpers -----------------
// function egcd(a, b) {
//   a = a < 0n ? -a : a;
//   b = b < 0n ? -b : b;
//   let s0 = 1n, s1 = 0n, t0 = 0n, t1 = 1n;
//   while (b !== 0n) {
//     const q = a / b;
//     const r = a - q * b;
//     a = b; b = r;
//     const s2 = s0 - q * s1; s0 = s1; s1 = s2;
//     const t2 = t0 - q * t1; t0 = t1; t1 = t2;
//   }
//   return [a, s0, t0];
// }

// function modInv(a, p = P) {
//   let A = ((a % p) + p) % p;
//   if (A === 0n) throw new Error("No inverse for 0");
//   const [g, s] = egcd(A, p);
//   if (g !== 1n && g !== -1n) throw new Error("Inverse does not exist");
//   // s may be negative; normalize:
//   return ((s % p) + p) % p;
// }

// function modAdd(a, b, p = P) { return ((a + b) % p + p) % p; }
// function modSub(a, b, p = P) { return ((a - b) % p + p) % p; }
// function modMul(a, b, p = P) { return ((a * b) % p + p) % p; }

// // ----------------- Polynomial ops (mod p) -----------------
// function polyAdd(A, B, p = P) {
//   const n = Math.max(A.length, B.length);
//   const C = new Array(n).fill(0n);
//   for (let i = 0; i < n; ++i) {
//     const av = i < A.length ? A[i] : 0n;
//     const bv = i < B.length ? B[i] : 0n;
//     C[i] = modAdd(av, bv, p);
//   }
//   return C;
// }

// function polyMul(A, B, p = P) {
//   const C = new Array(A.length + B.length - 1).fill(0n);
//   for (let i = 0; i < A.length; ++i) {
//     for (let j = 0; j < B.length; ++j) {
//       C[i + j] = modAdd(C[i + j], modMul(A[i], B[j], p), p);
//     }
//   }
//   return C;
// }

// function polyEval(A, x, p = P) {
//   let acc = 0n;
//   for (let i = A.length - 1; i >= 0; --i) {
//     acc = modAdd(modMul(acc, x, p), A[i], p);
//   }
//   return acc;
// }

// // ----------------- Parsing helpers (manual base parsing) -----------------
// function parseInBase(str, base) {
//   let val = 0n;
//   const b = BigInt(base);
//   for (let i = 0; i < str.length; ++i) {
//     const ch = str[i];
//     const cc = ch.charCodeAt(0);
//     let d;
//     if (48 <= cc && cc <= 57) d = cc - 48;
//     else if (65 <= cc && cc <= 90) d = cc - 55;
//     else if (97 <= cc && cc <= 122) d = cc - 87;
//     else throw new Error("Unsupported digit: " + ch);
//     if (BigInt(d) >= b) throw new Error(`Digit ${ch} out of range for base ${base}`);
//     val = val * b + BigInt(d);
//   }
//   return val;
// }

// function strDecimalToBigInt(s) {
//   let v = 0n;
//   for (let i = 0; i < s.length; ++i) {
//     const d = BigInt(s.charCodeAt(i) - 48);
//     v = v * 10n + d;
//   }
//   return v;
// }

// // ----------------- combinations generator -----------------
// function *combinationsIndices(n, k) {
//   function *rec(start, left, prefix) {
//     if (left === 0) { yield prefix.slice(); return; }
//     for (let i = start; i <= n - left; ++i) {
//       prefix.push(i);
//       yield* rec(i + 1, left - 1, prefix);
//       prefix.pop();
//     }
//   }
//   yield* rec(0, k, []);
// }

// // ----------------- Lagrange interpolation in field -----------------
// function interpolatePolynomial(xs, ys, p = P) {
//   const k = xs.length;
//   let poly = [0n];
//   for (let i = 0; i < k; ++i) {
//     let basis = [1n];
//     for (let m = 0; m < k; ++m) {
//       if (m === i) continue;
//       basis = polyMul(basis, [modSub(0n, xs[m], p), 1n], p);
//     }
//     let denom = 1n;
//     for (let m = 0; m < k; ++m) {
//       if (m === i) continue;
//       denom = modMul(denom, modSub(xs[i], xs[m], p), p);
//     }
//     const invDen = modInv(denom, p);
//     const scale = modMul(ys[i], invDen, p);
//     const scaledBasis = basis.map(c => modMul(c, scale, p));
//     poly = polyAdd(poly, scaledBasis, p);
//   }
//   return poly;
// }

// // ----------------- Reconstruction (≤1 bad share) -----------------
// function reconstructWithOnePossibleError(shares, k, p = P) {
//   const pts = shares.map(s => [s.x % p, s.y % p]);
//   const n = pts.length;
//   if (k < 2 || k > n) throw new Error("k must be in [2,n]");
//   let best = null;
//   for (const idxs of combinationsIndices(n, k)) {
//     const xs = idxs.map(i => pts[i][0]);
//     const ys = idxs.map(i => pts[i][1]);
//     let poly;
//     try { poly = interpolatePolynomial(xs, ys, p); } catch (e) { continue; }
//     let mismatches = 0, badIdx = null;
//     for (let j = 0; j < n; ++j) {
//       const [xj, yj] = pts[j];
//       const yhat = polyEval(poly, xj, p);
//       if (yhat !== yj) {
//         mismatches++;
//         badIdx = j;
//         if (mismatches > 1) break;
//       }
//     }
//     if (mismatches <= 1) {
//       if (!best || mismatches < best[0]) {
//         best = [mismatches, badIdx, poly];
//         if (mismatches === 0) break;
//       }
//     }
//   }
//   if (!best) throw new Error("No consistent polynomial found (maybe >1 bad share)");
//   const [, badIndex, poly] = best;
//   return { secret: polyEval(poly, 0n, p), badIndex, poly };
// }

// // ----------------- run single testcase -----------------
// function runTestcase(data) {
//   const k = Number(data.keys.k);
//   const entries = [];
//   for (const key of Object.keys(data)) {
//     if (key === "keys") continue;
//     const x = strDecimalToBigInt(key);
//     const base = Number(data[key].base);
//     const y = parseInBase(data[key].value, base);
//     entries.push({ x, y });
//   }
//   entries.sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
//   return reconstructWithOnePossibleError(entries, k, P);
// }

// // ----------------- MAIN: read testcases.json and process -----------------
// try {
//   const raw = fs.readFileSync("testcases.json", "utf8");
//   const testcases = JSON.parse(raw);
//   const outputs = [];
//   for (let i = 0; i < testcases.length; ++i) {
//     try {
//       const res = runTestcase(testcases[i]);
//       outputs.push({
//         secret: res.secret.toString(),
//         coefficients: res.poly ? res.poly.slice(0, Number(testcases[i].keys.k)).map(c => c.toString()) : null,
//         bad_share_index: res.badIndex === null ? null : res.badIndex,
//       });
//     } catch (e) {
//       outputs.push({ error: String(e) });
//     }
//   }
//   console.log(JSON.stringify(outputs, null, 2));
// } catch (e) {
//   console.error("Fatal error:", e.toString());
//   console.error("Ensure testcases.json is a JSON array of testcase objects.");
// }
// reconstruct.js
// k-of-n secret reconstruction with up to 1 bad share.
// Extended: if >1 bad share, list possible bad shares instead of [].

const fs = require("fs");

// ----------------- Big prime -----------------
const P = (1n << 521n) - 1n;

// ----------------- modular integer helpers -----------------
function egcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  let s0 = 1n, s1 = 0n, t0 = 0n, t1 = 1n;
  while (b !== 0n) {
    const q = a / b;
    const r = a - q * b;
    a = b; b = r;
    const s2 = s0 - q * s1; s0 = s1; s1 = s2;
    const t2 = t0 - q * t1; t0 = t1; t1 = t2;
  }
  return [a, s0, t0];
}
function modInv(a, p = P) {
  let A = ((a % p) + p) % p;
  if (A === 0n) throw new Error("No inverse for 0");
  const [g, s] = egcd(A, p);
  if (g !== 1n && g !== -1n) throw new Error("Inverse does not exist");
  return ((s % p) + p) % p;
}
function modAdd(a, b, p = P) { return ((a + b) % p + p) % p; }
function modSub(a, b, p = P) { return ((a - b) % p + p) % p; }
function modMul(a, b, p = P) { return ((a * b) % p + p) % p; }

// ----------------- Polynomial ops -----------------
function polyAdd(A, B, p = P) {
  const n = Math.max(A.length, B.length);
  const C = new Array(n).fill(0n);
  for (let i = 0; i < n; ++i) {
    const av = i < A.length ? A[i] : 0n;
    const bv = i < B.length ? B[i] : 0n;
    C[i] = modAdd(av, bv, p);
  }
  return C;
}
function polyMul(A, B, p = P) {
  const C = new Array(A.length + B.length - 1).fill(0n);
  for (let i = 0; i < A.length; ++i) {
    for (let j = 0; j < B.length; ++j) {
      C[i + j] = modAdd(C[i + j], modMul(A[i], B[j], p), p);
    }
  }
  return C;
}
function polyEval(A, x, p = P) {
  let acc = 0n;
  for (let i = A.length - 1; i >= 0; --i) {
    acc = modAdd(modMul(acc, x, p), A[i], p);
  }
  return acc;
}

// ----------------- Parsing helpers -----------------
function parseInBase(str, base) {
  let val = 0n;
  const b = BigInt(base);
  for (let i = 0; i < str.length; ++i) {
    const ch = str[i];
    const cc = ch.charCodeAt(0);
    let d;
    if (48 <= cc && cc <= 57) d = cc - 48;
    else if (65 <= cc && cc <= 90) d = cc - 55;
    else if (97 <= cc && cc <= 122) d = cc - 87;
    else throw new Error("Unsupported digit: " + ch);
    if (BigInt(d) >= b) throw new Error(`Digit ${ch} out of range for base ${base}`);
    val = val * b + BigInt(d);
  }
  return val;
}
function strDecimalToBigInt(s) {
  let v = 0n;
  for (let i = 0; i < s.length; ++i) {
    const d = BigInt(s.charCodeAt(i) - 48);
    v = v * 10n + d;
  }
  return v;
}

// ----------------- combinations generator -----------------
function *combinationsIndices(n, k) {
  function *rec(start, left, prefix) {
    if (left === 0) { yield prefix.slice(); return; }
    for (let i = start; i <= n - left; ++i) {
      prefix.push(i);
      yield* rec(i + 1, left - 1, prefix);
      prefix.pop();
    }
  }
  yield* rec(0, k, []);
}

// ----------------- Lagrange interpolation -----------------
function interpolatePolynomial(xs, ys, p = P) {
  const k = xs.length;
  let poly = [0n];
  for (let i = 0; i < k; ++i) {
    let basis = [1n];
    for (let m = 0; m < k; ++m) {
      if (m === i) continue;
      basis = polyMul(basis, [modSub(0n, xs[m], p), 1n], p);
    }
    let denom = 1n;
    for (let m = 0; m < k; ++m) {
      if (m === i) continue;
      denom = modMul(denom, modSub(xs[i], xs[m], p), p);
    }
    const invDen = modInv(denom, p);
    const scale = modMul(ys[i], invDen, p);
    const scaledBasis = basis.map(c => modMul(c, scale, p));
    poly = polyAdd(poly, scaledBasis, p);
  }
  return poly;
}

// ----------------- Reconstruction (≤1 bad share) -----------------
function reconstructWithOnePossibleError(shares, k, p = P) {
  const pts = shares.map(s => [s.x % p, s.y % p]);
  const n = pts.length;
  if (k < 2 || k > n) throw new Error("k must be in [2,n]");
  let best = null;
  for (const idxs of combinationsIndices(n, k)) {
    const xs = idxs.map(i => pts[i][0]);
    const ys = idxs.map(i => pts[i][1]);
    let poly;
    try { poly = interpolatePolynomial(xs, ys, p); } catch (e) { continue; }
    let mismatches = 0, badIdx = null;
    for (let j = 0; j < n; ++j) {
      const [xj, yj] = pts[j];
      const yhat = polyEval(poly, xj, p);
      if (yhat !== yj) {
        mismatches++;
        badIdx = j;
        if (mismatches > 1) break;
      }
    }
    if (mismatches <= 1) {
      if (!best || mismatches < best[0]) {
        best = [mismatches, badIdx, poly];
        if (mismatches === 0) break;
      }
    }
  }
  if (!best) {
    // fallback detection: list shares that never fit
    const badCandidates = [];
    for (let j = 0; j < n; ++j) {
      let ok = false;
      for (const idxs of combinationsIndices(n, k)) {
        if (idxs.includes(j)) continue;
        const xs = idxs.map(i => pts[i][0]);
        const ys = idxs.map(i => pts[i][1]);
        let poly;
        try { poly = interpolatePolynomial(xs, ys, p); } catch { continue; }
        const [xj, yj] = pts[j];
        if (polyEval(poly, xj, p) === yj) { ok = true; break; }
      }
      if (!ok) badCandidates.push(j + 1); // +1 to map to share label
    }
    return { error: "No consistent polynomial found", badCandidates };
  }
  const [, badIndex, poly] = best;
  return { secret: polyEval(poly, 0n, p), badIndex, poly, badCandidates: [] };
}

// ----------------- run single testcase -----------------
function runTestcase(data) {
  const k = Number(data.keys.k);
  const entries = [];
  for (const key of Object.keys(data)) {
    if (key === "keys") continue;
    const x = strDecimalToBigInt(key);
    const base = Number(data[key].base);
    const y = parseInBase(data[key].value, base);
    entries.push({ x, y });
  }
  entries.sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
  return reconstructWithOnePossibleError(entries, k, P);
}

// ----------------- MAIN -----------------
try {
  const raw = fs.readFileSync("testcases.json", "utf8");
  const testcases = JSON.parse(raw);
  for (let i = 0; i < testcases.length; ++i) {
    console.log(`=== Testcase ${i + 1} ===`);
    try {
      const res = runTestcase(testcases[i]);
      if (res.error) {
        console.log("Error:", res.error);
        console.log("Possible Bad Share(s):", res.badCandidates);
        console.log("Accuracy: 0%");
      } else {
        console.log("Secret:", res.secret.toString());
        console.log("Coefficients:", res.poly.slice(0, Number(testcases[i].keys.k)).map(c => c.toString()));
        console.log("Bad Share Index:", res.badIndex === null ? null : res.badIndex + 1);
        console.log("Possible Bad Share(s):", res.badCandidates);
        const n = Number(testcases[i].keys.n);
        const acc = ((n - (res.badIndex === null ? 0 : 1)) / n * 100).toFixed(2);
        console.log("Accuracy:", acc + "%");
      }
    } catch (e) {
      console.log("Fatal error:", String(e));
    }
    console.log();
  }
} catch (e) {
  console.error("Fatal error:", e.toString());
  console.error("Ensure testcases.json is a JSON array of testcase objects.");
}
