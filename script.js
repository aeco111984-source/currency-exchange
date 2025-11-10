// Prime Exchange — XE-grade consumer converter with all-in provider comparison
// Swap in live feeds later; this file is fully drop-in for static hosting.

document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const amountEl = document.getElementById("amount");
  const fromEl = document.getElementById("from");
  const toEl = document.getElementById("to");
  const swapBtn = document.getElementById("swap");
  const convertBtn = document.getElementById("convert");
  const headlineEl = document.getElementById("headline");
  const lineA = document.getElementById("lineA");
  const lineB = document.getElementById("lineB");
  const interbankEl = document.getElementById("interbank");
  const brokerEl = document.getElementById("broker");
  const spreadEl = document.getElementById("spread");
  const timeEl = document.getElementById("time");

  // Provider rows
  const providerIds = ["wise","western","moneygram","revolut","remitly","xoom","ofx","worldremit","currencyfair","skrill","paysend","instarem","remit2india"];
  const rows = Object.fromEntries(providerIds.map(id => [id, document.getElementById(id)]));

  // --- Mock mid rates (symmetric-ish). Replace with live API later.
  const MID = {
    EUR: { USD: 1.0720, GBP: 0.8550, JPY: 162.50, CAD: 1.4600 },
    USD: { EUR: 0.9330, GBP: 0.7970, JPY: 151.70, CAD: 1.3600 },
    GBP: { EUR: 1.1696, USD: 1.2550, JPY: 191.30, CAD: 1.7200 },
    JPY: { EUR: 0.00615, USD: 0.00659, GBP: 0.00523, CAD: 0.01100 },
    CAD: { EUR: 0.6849, USD: 0.7350, GBP: 0.5814, JPY: 90.91 }
  };

  // Provider model (margin vs mid + flat fee in base)
  const PROVIDERS = [
    { id:"wise",       name:"Wise",         marginPct:0.10, fee:0.99, eta:"Same-day" },
    { id:"western",    name:"Western Union",marginPct:1.80, fee:2.90, eta:"Minutes–Hours" },
    { id:"moneygram",  name:"MoneyGram",    marginPct:1.50, fee:1.99, eta:"Minutes–Hours" },
    { id:"revolut",    name:"Revolut",      marginPct:0.20, fee:0.00, eta:"Same-day" },
    { id:"remitly",    name:"Remitly",      marginPct:1.20, fee:1.99, eta:"Hours–1d" },
    { id:"xoom",       name:"Xoom (PayPal)",marginPct:1.60, fee:2.99, eta:"Hours–1d" },
    { id:"ofx",        name:"OFX",          marginPct:0.35, fee:0.00, eta:"1–2d" },
    { id:"worldremit", name:"WorldRemit",   marginPct:1.10, fee:2.49, eta:"Hours–1d" },
    { id:"currencyfair",name:"CurrencyFair",marginPct:0.45, fee:3.00, eta:"1–2d" },
    { id:"skrill",     name:"Skrill",       marginPct:1.40, fee:1.99, eta:"Hours–1d" },
    { id:"paysend",    name:"PaySend",      marginPct:0.90, fee:1.00, eta:"Hours–1d" },
    { id:"instarem",   name:"InstaReM",     marginPct:0.60, fee:1.50, eta:"1–2d" },
    { id:"remit2india",name:"Remit2India",  marginPct:1.30, fee:2.00, eta:"1–2d" }
  ];

  // Helpers
  const nowGMT = () => new Date().toUTCString().split(" ")[4];
  const fmt = (n, d=4) => Number(n).toFixed(d);

  function getMid(base, quote) {
    const m = MID?.[base]?.[quote];
    if (!m) return null;
    // tiny jitter to feel live
    const jitter = 1 + (Math.random() - 0.5) * 0.001; // ±0.05%
    return +(m * jitter).toFixed(6);
  }

  function updateURL(amt, base, quote) {
    const url = new URL(window.location.href);
    url.searchParams.set("amount", String(amt));
    url.searchParams.set("from", base);
    url.searchParams.set("to", quote);
    window.history.replaceState({}, "", url.toString());
  }

  function readURL() {
    const url = new URL(window.location.href);
    const qAmt = parseFloat(url.searchParams.get("amount") || "100");
    const qFrom = (url.searchParams.get("from") || "").toUpperCase();
    const qTo   = (url.searchParams.get("to")   || "").toUpperCase();
    if (!isNaN(qAmt)) amountEl.value = String(qAmt);
    if (["EUR","USD","GBP","JPY","CAD"].includes(qFrom)) fromEl.value = qFrom;
    if (["EUR","USD","GBP","JPY","CAD"].includes(qTo))   toEl.value   = qTo;
  }

  function softLocalDefault() {
    // Only applied if URL didn't specify. Keep it simple and explicit.
    if (fromEl.value || toEl.value) return;
    try {
      const lang = (navigator.language || "").toLowerCase();
      if (lang.startsWith("en-gb")) { fromEl.value="GBP"; toEl.value="USD"; }
      else if (lang.startsWith("en-ca") || lang.startsWith("fr-ca")) { fromEl.value="CAD"; toEl.value="USD"; }
      else if (lang.startsWith("ja")) { fromEl.value="JPY"; toEl.value="USD"; }
      else { fromEl.value="EUR"; toEl.value="USD"; }
    } catch { /* keep EUR→USD */ }
  }

  function compute() {
    const amt = Math.max(0, parseFloat(amountEl.value || "0"));
    const base = fromEl.value;
    const quote = toEl.value;

    const m = getMid(base, quote);
    if (!m) { alert("Pair not available in demo."); return; }

    // Generic “retail/broker” reference
    const brokerRate = m * (1 - 0.004); // 0.40% off mid (illustrative)
    const spreadPct = ((m - brokerRate)/m)*100;

    // Dominant output + reciprocals
    headlineEl.textContent = `${fmt(amt,2)} ${base} = ${fmt(amt*m,2)} ${quote}`;
    lineA.textContent = `1 ${base} = ${fmt(m)} ${quote}`;
    lineB.textContent = `1 ${quote} = ${fmt(1/m)} ${base}`;
    interbankEl.textContent = fmt(m);
    brokerEl.textContent = fmt(brokerRate);
    spreadEl.textContent = fmt(spreadPct,2) + "%";
    timeEl.textContent = nowGMT();

    // Provider comparison: all-in (amount * rate − fee)
    const variants = PROVIDERS.map(p => {
      const rate = m * (1 - p.marginPct/100);
      const received = amt * rate - p.fee;
      return { ...p, rate, received };
    });

    // Best by received
    const best = variants.reduce((a,b)=> a.received > b.received ? a : b, variants[0]);

    // Paint rows
    variants.forEach(v => {
      const row = rows[v.id];
      if (!row) return;
      row.children[0].textContent = v.name;
      row.children[1].textContent = fmt(v.rate);
      row.children[2].textContent = `${fmt(v.fee,2)} ${base}`;
      row.children[3].textContent = `${fmt(v.received,2)} ${quote}`;
      row.children[4].textContent = v.eta;
      row.classList.toggle("highlight", v.id === best.id);
    });

    // Shareable URL
    updateURL(amt, base, quote);
  }

  // Wire up
  convertBtn.addEventListener("click", compute);
  swapBtn.addEventListener("click", () => {
    const t = fromEl.value; fromEl.value = toEl.value; toEl.value = t; compute();
  });

  // Init: URL params → soft local default → compute → refresh every 60s
  readURL();
  if (!new URL(location.href).searchParams.get("from")) softLocalDefault();
  compute();
  setInterval(compute, 60000);
});