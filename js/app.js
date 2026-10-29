const STATES = {
  sp: {
    key: "sp",
    label: "São Paulo",
    short: "SP",
    uf: "35",
    geo: "data/sp-municipios.geojson",
    names: "data/sp-lookup.json",
    color: "#1f6b5a",
    soft: "#cfe8df",
  },
  mg: {
    key: "mg",
    label: "Minas Gerais",
    short: "MG",
    uf: "31",
    geo: "data/mg-municipios.geojson",
    names: "data/mg-lookup.json",
    color: "#9a4e1b",
    soft: "#f0d9c4",
  },
  rj: {
    key: "rj",
    label: "Rio de Janeiro",
    short: "RJ",
    uf: "33",
    geo: "data/rj-municipios.geojson",
    names: "data/rj-lookup.json",
    color: "#2c4a7c",
    soft: "#d4deef",
  },
  es: {
    key: "es",
    label: "Espírito Santo",
    short: "ES",
    uf: "32",
    geo: "data/es-municipios.geojson",
    names: "data/es-lookup.json",
    color: "#5a6b2f",
    soft: "#e0e6c8",
  },
  ba: {
    key: "ba",
    label: "Bahia",
    short: "BA",
    uf: "29",
    geo: "data/ba-municipios.geojson",
    names: "data/ba-lookup.json",
    color: "#8a6d1f",
    soft: "#ebe0b8",
  },
  se: {
    key: "se",
    label: "Sergipe",
    short: "SE",
    uf: "28",
    geo: "data/se-municipios.geojson",
    names: "data/se-lookup.json",
    color: "#7a3f4d",
    soft: "#ecd8dd",
  },
  al: {
    key: "al",
    label: "Alagoas",
    short: "AL",
    uf: "27",
    geo: "data/al-municipios.geojson",
    names: "data/al-lookup.json",
    color: "#4a5c78",
    soft: "#d7dee8",
  },
};

const ALL_KEYS = Object.keys(STATES);

const UF_TO_KEY = Object.fromEntries(
  Object.values(STATES).map((s) => [s.uf, s.key])
);

const map = L.map("map", {
  zoomControl: true,
  attributionControl: true,
}).setView([-14.5, -42], 5);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · malhas IBGE',
  maxZoom: 19,
}).addTo(map);

const els = {
  count: document.getElementById("stat-count"),
  uf: document.getElementById("stat-uf"),
  badge: document.getElementById("map-badge"),
  search: document.getElementById("search"),
  results: document.getElementById("results"),
  detailEmpty: document.getElementById("detail-empty"),
  detailGrid: document.getElementById("detail-grid"),
  dNome: document.getElementById("d-nome"),
  dCod: document.getElementById("d-cod"),
  dUf: document.getElementById("d-uf"),
  dDistrito: document.getElementById("d-distrito"),
  dVolume: document.getElementById("d-volume"),
  dVolumeMarcas: document.getElementById("d-volume-marcas"),
  dVendas: document.getElementById("d-vendas"),
  volume: document.getElementById("stat-volume"),
  distritoFilter: document.getElementById("distrito-filter"),
  distritoAll: document.getElementById("distrito-all"),
  distritoNone: document.getElementById("distrito-none"),
  distritoSelected: document.getElementById("distrito-selected"),
  legendDistritos: document.getElementById("legend-distritos"),
  heatToggle: document.getElementById("heat-toggle"),
  pinsToggle: document.getElementById("pins-toggle"),
  heatRank: document.getElementById("heat-rank"),
  canalFilter: document.getElementById("canal-filter"),
  segBtns: [...document.querySelectorAll(".seg__btn[data-state]")],
  marcaBtns: [...document.querySelectorAll(".seg__btn[data-marca]")],
};

let currentStates = new Set(ALL_KEYS); // multi-select; todos = ALL_KEYS
let currentDistritos = new Set(); // vazio = todos os distritos (respeitando marca)
let currentMarca = "";

function isAllStatesSelected() {
  return currentStates.size === 0 || currentStates.size === ALL_KEYS.length;
}

function activeStateKeys() {
  if (isAllStatesSelected()) return [...ALL_KEYS];
  return ALL_KEYS.filter((k) => currentStates.has(k));
}

function stateSelectionLabel() {
  const keys = activeStateKeys();
  if (keys.length === ALL_KEYS.length) return "Todos";
  return keys.map((k) => STATES[k].short).join("+");
}

function syncStateButtons() {
  const all = isAllStatesSelected();
  els.segBtns.forEach((btn) => {
    const key = btn.dataset.state;
    if (key === "all") {
      btn.classList.toggle("is-active", all);
      btn.setAttribute("aria-pressed", all ? "true" : "false");
      return;
    }
    const on = !all && currentStates.has(key);
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function toggleStateSelection(key) {
  if (key === "all") {
    currentStates = new Set(ALL_KEYS);
    return loadStates();
  }

  if (isAllStatesSelected()) {
    currentStates = new Set([key]);
  } else if (currentStates.has(key)) {
    currentStates.delete(key);
    if (currentStates.size === 0) currentStates = new Set(ALL_KEYS);
  } else {
    currentStates.add(key);
    if (currentStates.size === ALL_KEYS.length) {
      currentStates = new Set(ALL_KEYS);
    }
  }
  return loadStates();
}
let layerGroup = null;
let pinLayer = null;
let heatLayer = null;
let nameByCode = {};
let metaByCode = {};
let featureByCode = {};
let selectedCode = null;
let visibleCodes = new Set();
let distritoData = null;
let diagnoseData = null;
let pinsData = null;
let pinCodes = new Set();
let vendasHeatData = null;
let heatEnabled = true;
let pinsEnabled = true;
let currentCanais = new Set(); // vazio = todos os canais
let heatMaxQty = 0;
let volumeMaxActive = 0;
let excludedCodes = new Set();
const cache = {};
let loadToken = 0;

const pinIcon = L.divIcon({
  className: "city-pin",
  html: '<span class="city-pin__dot" aria-hidden="true"></span>',
  iconSize: [28, 36],
  iconAnchor: [14, 36],
  popupAnchor: [0, -30],
});

function formatVolume(n) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function diagnoseOf(code) {
  return diagnoseData?.byIbge?.[String(code)] || null;
}

function volumeOf(code) {
  return Number(diagnoseOf(code)?.volumeTotal || 0);
}

function vendasOf(code) {
  return vendasHeatData?.byIbge?.[String(code)] || null;
}

function isAllCanaisSelected() {
  const all = vendasHeatData?.canais || [];
  return currentCanais.size === 0 || currentCanais.size === all.length;
}

function activeCanais() {
  const all = vendasHeatData?.canais || [];
  if (isAllCanaisSelected()) return [...all];
  return all.filter((c) => currentCanais.has(c));
}

function vendasMetrics(code) {
  const raw = vendasOf(code);
  if (!raw) return null;
  if (isAllCanaisSelected()) {
    return {
      qty: Number(raw.qty || 0),
      receita: Number(raw.receita || 0),
      filiais: raw.filiais || [],
      weight: Number(raw.weight || 0),
    };
  }
  let qty = 0;
  let receita = 0;
  for (const canal of activeCanais()) {
    const bc = raw.byCanal?.[canal];
    if (!bc) continue;
    qty += Number(bc.qty || 0);
    receita += Number(bc.receita || 0);
  }
  if (qty <= 0) return null;
  return {
    qty,
    receita,
    filiais: raw.filiais || [],
    weight: heatMaxQty > 0 ? Math.sqrt(qty / heatMaxQty) : 0,
  };
}

function refreshHeatMax() {
  let max = 0;
  for (const point of vendasHeatData?.points || []) {
    const code = String(point.ibge);
    if (!visibleCodes.has(code)) continue;
    const m = vendasMetrics(code);
    if (m && m.qty > max) max = m.qty;
  }
  // when filtering canais, recomputed weight uses heatMaxQty;
  // seed max from raw filtered qty without weight recursion
  if (!isAllCanaisSelected()) {
    max = 0;
    for (const point of vendasHeatData?.points || []) {
      const code = String(point.ibge);
      if (!visibleCodes.has(code)) continue;
      const raw = vendasOf(code);
      if (!raw) continue;
      let qty = 0;
      for (const canal of activeCanais()) {
        qty += Number(raw.byCanal?.[canal]?.qty || 0);
      }
      if (qty > max) max = qty;
    }
  }
  heatMaxQty = max;
}

function heatFillForWeight(weight) {
  const t = Math.max(0, Math.min(1, Number(weight) || 0));
  if (t < 0.25) return "#e8f5e9";
  if (t < 0.45) return "#a5d6a7";
  if (t < 0.65) return "#66bb6a";
  if (t < 0.85) return "#2e7d32";
  return "#1b5e20";
}

function stateFromCode(code) {
  const prefix = String(code).slice(0, 2);
  const key = UF_TO_KEY[prefix];
  return key ? STATES[key] : STATES.sp;
}

function themeForFeature(feature) {
  const key =
    feature.properties._uf || stateFromCode(feature.properties.codarea).key;
  return STATES[key];
}

function distritosOf(code) {
  return distritoData?.byIbge?.[String(code)]?.distritos || [];
}

function marcaOfName(name) {
  const m = String(name)
    .trim()
    .toUpperCase()
    .match(/(AG|AS|DKB)$/);
  return m ? m[1] : "";
}

function baseOfDistrito(name) {
  let base = String(name)
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s*-\s*(AG|AS|DKB)$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (base === "SPCENTRO") base = "SP CENTRO";
  if (base === "PARAPIRANGA") base = "PARIPIRANGA";
  return base;
}

// Paleta categórica de alto contraste (vizinhos ficam bem distintos)
const DISTRITO_PALETTE = [
  "#e41a1c",
  "#377eb8",
  "#4daf4a",
  "#984ea3",
  "#ff7f00",
  "#a65628",
  "#f781bf",
  "#1b9e77",
  "#d95f02",
  "#7570b3",
  "#e7298a",
  "#66a61e",
  "#e6ab02",
  "#666666",
  "#8dd3c7",
  "#fb8072",
  "#80b1d3",
  "#b3de69",
  "#fccde5",
  "#bc80bd",
  "#ccebc5",
  "#ffed6f",
  "#a6cee3",
  "#b2df8a",
  "#fb9a99",
  "#fdbf6f",
  "#cab2d6",
];

const distritoColorIndexByBase = new Map();

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function rgbToHex(r, g, b) {
  const to = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function mixHex(hex, other, t) {
  const a = hexToRgb(hex);
  const b = hexToRgb(other);
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

function ensureDistritoColorIndex() {
  if (distritoColorIndexByBase.size || !distritoData?.distritos?.length) return;
  const bases = [
    ...new Set(distritoData.distritos.map((d) => baseOfDistrito(d))),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  // Espaça índices na paleta para nomes próximos no alfabeto não ficarem com cores parecidas
  const step = 7;
  bases.forEach((base, i) => {
    distritoColorIndexByBase.set(
      base,
      (i * step) % DISTRITO_PALETTE.length
    );
  });
}

function colorForDistritoBase(base) {
  ensureDistritoColorIndex();
  let idx = distritoColorIndexByBase.get(base);
  if (idx == null) {
    let hash = 0;
    for (let i = 0; i < base.length; i++) hash = (hash * 33 + base.charCodeAt(i)) >>> 0;
    idx = hash % DISTRITO_PALETTE.length;
    distritoColorIndexByBase.set(base, idx);
  }
  const fill = DISTRITO_PALETTE[idx];
  return {
    stroke: mixHex(fill, "#000000", 0.45),
    fill,
    soft: mixHex(fill, "#ffffff", 0.28),
  };
}

function hasDistritoSelection() {
  return currentDistritos.size > 0;
}

function primaryDistritoName(code) {
  const dists = relevantDistritos(code);
  if (!dists.length) return "";
  if (hasDistritoSelection()) {
    const hit = dists.find((d) => currentDistritos.has(d));
    if (hit) return hit;
  }
  return dists[0];
}

function distritoThemeForCode(code) {
  const name = primaryDistritoName(code);
  if (!name) return null;
  return colorForDistritoBase(baseOfDistrito(name));
}

function distritoMatchesMarca(name) {
  if (!currentMarca) return true;
  return marcaOfName(name) === currentMarca;
}

function relevantDistritos(code) {
  return distritosOf(code).filter(distritoMatchesMarca);
}

function inActiveSelection(code) {
  const dists = relevantDistritos(code);
  if (hasDistritoSelection()) {
    return dists.some((d) => currentDistritos.has(d));
  }
  if (currentMarca) return dists.length > 0;
  return true;
}

function hasActiveFilter() {
  return Boolean(hasDistritoSelection() || currentMarca);
}

function volumeFillOpacity(code, selected) {
  const vol = volumeOf(code);
  if (!volumeMaxActive || vol <= 0) return selected ? 0.55 : 0.22;
  const t = Math.sqrt(vol / volumeMaxActive);
  return selected ? 0.55 + 0.4 * t : 0.22 + 0.58 * t;
}

function styleFeature(feature) {
  const code = String(feature.properties.codarea);
  const selected = code === selectedCode;
  const stateTheme = themeForFeature(feature);
  const distTheme = distritoThemeForCode(code);
  const active = inActiveSelection(code);
  const hasVol = volumeOf(code) > 0;
  const onlyStates = !hasActiveFilter();

  // Com marca/distrito ativo, esconde o que não pertence (ex.: só Agroceres no AG)
  if (hasActiveFilter() && !active) {
    return {
      color: "#000000",
      weight: 0,
      opacity: 0,
      fillColor: "#000000",
      fillOpacity: 0,
      interactive: false,
    };
  }

  // Heat de vendas Coplacana: destaca municípios com QTD/EMB no canal
  if (heatEnabled) {
    const venda = vendasMetrics(code);
    if (venda) {
      const w =
        heatMaxQty > 0
          ? Math.sqrt(venda.qty / heatMaxQty)
          : Number(venda.weight || 0);
      return {
        color: selected ? "#0d3b12" : "#1b5e20",
        weight: selected ? 2.4 : 1.1,
        opacity: 1,
        fillColor: selected ? "#1b5e20" : heatFillForWeight(w),
        fillOpacity: selected ? 0.92 : 0.72,
        interactive: true,
      };
    }
  }

  // Só filtro de estado: cada UF com sua cor
  if (onlyStates) {
    return {
      color: selected ? stateTheme.color : shadeColor(stateTheme.color, -18),
      weight: selected ? 2.2 : 0.55,
      opacity: 1,
      fillColor: selected ? stateTheme.color : stateTheme.soft,
      fillOpacity: selected
        ? 0.88
        : heatEnabled
          ? 0.22
          : hasVol
            ? Math.max(0.55, volumeFillOpacity(code, false))
            : 0.62,
      interactive: true,
    };
  }

  if (distTheme) {
    return {
      color: distTheme.stroke,
      weight: selected ? 2.4 : hasVol ? 1.35 : 0.9,
      opacity: 1,
      fillColor: selected ? distTheme.fill : distTheme.soft,
      fillOpacity: volumeFillOpacity(code, selected),
      interactive: true,
    };
  }

  return {
    color: selected ? stateTheme.color : "#243d36",
    weight: selected ? 2.2 : 0.45,
    opacity: 1,
    fillColor: selected ? stateTheme.color : hasVol ? "#c8d9c4" : "#ece8df",
    fillOpacity: selected ? 0.78 : hasVol ? volumeFillOpacity(code, false) : 0.28,
    interactive: true,
  };
}

function shadeColor(hex, percent) {
  const raw = String(hex || "#243d36").replace("#", "");
  const num = parseInt(raw.length === 3 ? raw.replace(/(.)/g, "$1$1") : raw, 16);
  if (Number.isNaN(num)) return hex;
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((num >> 16) + Math.round(255 * (percent / 100)));
  const g = clamp(((num >> 8) & 0xff) + Math.round(255 * (percent / 100)));
  const b = clamp((num & 0xff) + Math.round(255 * (percent / 100)));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function highlight(e) {
  const layer = e.target;
  const code = String(layer.feature.properties.codarea);
  if (code === selectedCode) return;
  if (hasActiveFilter() && !inActiveSelection(code)) return;
  const onlyStates = !hasActiveFilter();
  const stateTheme = themeForFeature(layer.feature);
  const distTheme = distritoThemeForCode(code);
  layer.setStyle({
    weight: 1.8,
    fillOpacity: 0.9,
    fillColor: onlyStates
      ? stateTheme.color
      : distTheme
        ? distTheme.fill
        : undefined,
  });
  layer.bringToFront();
}

function resetHighlight(e) {
  if (!layerGroup) return;
  layerGroup.resetStyle(e.target);
}

function selectMunicipio(code, { fly = true } = {}) {
  selectedCode = String(code);
  const meta = metaByCode[selectedCode];
  const nome =
    meta?.nome || nameByCode[selectedCode] || `Código ${selectedCode}`;
  const state = meta?.state || stateFromCode(selectedCode);
  const dists = relevantDistritos(selectedCode);
  const allDists = distritosOf(selectedCode);

  els.detailEmpty.hidden = true;
  els.detailGrid.hidden = false;
  els.dNome.textContent = nome;
  els.dCod.textContent = selectedCode;
  els.dUf.textContent = `${state.label} (${state.short})`;
  els.dDistrito.textContent = dists.length
    ? dists.join(", ")
    : allDists.length
      ? allDists.join(", ")
      : "Sem distrito na planilha";

  const diag = diagnoseOf(selectedCode);
  if (diag) {
    const diagDists = [
      ...(diag.distritosAg || []),
      ...(diag.distritosAs || []),
      ...(diag.distritosDkb || []),
    ];
    if (diagDists.length && (!dists.length || currentMarca === "AG")) {
      const prefer = currentMarca
        ? currentMarca === "AG"
          ? diag.distritosAg
          : currentMarca === "AS"
            ? diag.distritosAs
            : diag.distritosDkb
        : diag.distritosAg;
      if (prefer?.length) els.dDistrito.textContent = prefer.join(", ");
    }
    els.dVolume.textContent = formatVolume(diag.volumeTotal);
    els.dVolumeMarcas.textContent = `AG ${formatVolume(diag.volumeAg)} · AS ${formatVolume(diag.volumeAs)} · DKB ${formatVolume(diag.volumeDkb)}`;
  } else {
    els.dVolume.textContent = "Sem volume na Diagnose";
    els.dVolumeMarcas.textContent = "—";
  }

  const venda = vendasMetrics(selectedCode);
  if (els.dVendas) {
    if (venda) {
      const filialLabel = (venda.filiais || []).join(", ") || "—";
      const canalLabel = isAllCanaisSelected()
        ? "todos canais"
        : activeCanais().join(", ");
      els.dVendas.textContent = `${formatVolume(venda.qty)} · ${filialLabel} · ${canalLabel}`;
    } else {
      els.dVendas.textContent = "Sem vendas Coplacana no filtro";
    }
  }

  if (layerGroup) layerGroup.setStyle(styleFeature);

  const layer = featureByCode[selectedCode];
  if (layer && fly) {
    map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 10 });
  }
}

function onEachFeature(feature, layer) {
  const code = String(feature.properties.codarea);
  const meta = metaByCode[code];
  const nome = meta?.nome || nameByCode[code] || code;
  const state = meta?.state || stateFromCode(code);
  const dists = distritosOf(code);
  featureByCode[code] = layer;

  const distLabel = dists.length ? ` · ${dists.join(", ")}` : "";
  const vol = volumeOf(code);
  const volLabel = vol > 0 ? ` · vol. ${formatVolume(vol)}` : "";
  layer.bindTooltip(`${nome} · ${state.short}${distLabel}${volLabel}`, {
    sticky: true,
    className: "muni-tooltip",
    direction: "top",
    opacity: 0.95,
  });

  layer.on({
    mouseover: highlight,
    mouseout: resetHighlight,
    click: () => selectMunicipio(code, { fly: false }),
  });
}

async function fetchState(key) {
  if (cache[key]) return cache[key];

  const theme = STATES[key];
  const [geo, names] = await Promise.all([
    fetch(theme.geo).then((r) => {
      if (!r.ok) throw new Error(`Falha ao carregar ${theme.geo}`);
      return r.json();
    }),
    fetch(theme.names).then((r) => {
      if (!r.ok) throw new Error(`Falha ao carregar ${theme.names}`);
      return r.json();
    }),
  ]);

  for (const feature of geo.features || []) {
    feature.properties._uf = key;
  }

  cache[key] = { geo, names, theme };
  return cache[key];
}

async function loadDistritoData() {
  if (distritoData) return distritoData;
  const res = await fetch("data/distrito-municipios.json");
  if (!res.ok) throw new Error("Falha ao carregar distritos");
  distritoData = await res.json();
  distritoColorIndexByBase.clear();
  ensureDistritoColorIndex();
  return distritoData;
}

async function loadDiagnoseData() {
  if (diagnoseData) return diagnoseData;
  try {
    const res = await fetch("data/diagnose-volumes.json");
    if (!res.ok) throw new Error("Falha ao carregar volumes Diagnose");
    diagnoseData = await res.json();
  } catch (err) {
    console.warn("Volumes Diagnose indisponíveis", err);
    diagnoseData = { byIbge: {}, byDistrito: {}, distritosAg: [] };
  }
  return diagnoseData;
}

async function loadPinsData() {
  if (pinsData) return pinsData;
  try {
    const res = await fetch("data/pins-cidades.json");
    if (!res.ok) throw new Error("Falha ao carregar pins");
    pinsData = await res.json();
    pinCodes = new Set((pinsData.pins || []).map((p) => String(p.ibge)));
  } catch (err) {
    console.warn("Pins de cidades indisponíveis", err);
    pinsData = { pins: [] };
    pinCodes = new Set();
  }
  return pinsData;
}

function clearPins() {
  if (pinLayer) {
    map.removeLayer(pinLayer);
    pinLayer = null;
  }
}

function clearHeat() {
  if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }
}

async function loadVendasHeatData() {
  if (vendasHeatData) return vendasHeatData;
  try {
    const res = await fetch("data/vendas-filiais-heatmap.json");
    if (!res.ok) throw new Error("Falha ao carregar heat de vendas");
    vendasHeatData = await res.json();
  } catch (err) {
    console.warn("Heat de vendas indisponível", err);
    vendasHeatData = { byIbge: {}, points: [], stats: {} };
  }
  return vendasHeatData;
}

function refreshCanalOptions() {
  if (!els.canalFilter) return;
  const canais = vendasHeatData?.canais || [];
  const meta = vendasHeatData?.canaisMeta || {};
  const allOn = isAllCanaisSelected();

  const buttons = [
    `<button class="seg__btn${allOn ? " is-active" : ""}" type="button" data-canal="all" aria-pressed="${allOn}">Todos</button>`,
  ];
  for (const canal of canais) {
    const on = !allOn && currentCanais.has(canal);
    const qty = meta[canal]?.qty;
    const extra =
      qty != null ? ` · ${Number(qty).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}` : "";
    const safe = String(canal)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
    buttons.push(
      `<button class="seg__btn${on ? " is-active" : ""}" type="button" data-canal="${safe}" aria-pressed="${on}" title="${safe}${extra}">${safe}</button>`
    );
  }
  els.canalFilter.innerHTML = buttons.join("");
}

function toggleCanalSelection(canal) {
  const all = vendasHeatData?.canais || [];
  if (canal === "all") {
    currentCanais = new Set();
  } else if (isAllCanaisSelected()) {
    currentCanais = new Set([canal]);
  } else if (currentCanais.has(canal)) {
    currentCanais.delete(canal);
    if (currentCanais.size === 0) currentCanais = new Set();
  } else {
    currentCanais.add(canal);
    if (currentCanais.size === all.length) currentCanais = new Set();
  }
  refreshCanalOptions();
  refreshHeatMax();
  if (layerGroup) layerGroup.setStyle(styleFeature);
  refreshHeat();
}

function refreshHeatRank() {
  if (!els.heatRank) return;
  refreshHeatMax();
  const ranked = (vendasHeatData?.points || [])
    .map((p) => {
      const code = String(p.ibge);
      if (!visibleCodes.has(code)) return null;
      const m = vendasMetrics(code);
      if (!m) return null;
      return { ...p, qty: m.qty };
    })
    .filter(Boolean)
    .sort((a, b) => b.qty - a.qty);

  if (!ranked.length) {
    els.heatRank.innerHTML =
      "<li>Nenhuma filial no canal/recorte atual</li>";
    return;
  }
  els.heatRank.innerHTML = ranked
    .slice(0, 12)
    .map((p, i) => {
      const label = `${p.municipio} (${p.uf}) · ${formatVolume(p.qty)}`;
      return `<li><button type="button" data-heat-code="${p.ibge}">${i + 1}. ${label}</button></li>`;
    })
    .join("");
}

function refreshHeat() {
  clearHeat();
  refreshHeatRank();
  if (!heatEnabled || typeof L.heatLayer !== "function" || !layerGroup) return;

  refreshHeatMax();
  const latlngs = [];
  for (const point of vendasHeatData?.points || []) {
    const code = String(point.ibge);
    if (!visibleCodes.has(code)) continue;
    if (hasActiveFilter() && !inActiveSelection(code)) continue;
    const metrics = vendasMetrics(code);
    if (!metrics) continue;
    const layer = featureByCode[code];
    if (!layer) continue;
    const c = layer.getBounds().getCenter();
    const intensity = Math.max(
      0.2,
      heatMaxQty > 0 ? Math.sqrt(metrics.qty / heatMaxQty) : 0
    );
    const copies = intensity > 0.75 ? 3 : intensity > 0.45 ? 2 : 1;
    for (let i = 0; i < copies; i++) {
      latlngs.push([c.lat, c.lng, intensity]);
    }
  }
  if (!latlngs.length) return;

  heatLayer = L.heatLayer(latlngs, {
    radius: 32,
    blur: 24,
    maxZoom: 11,
    max: 1,
    minOpacity: 0.35,
    gradient: {
      0.2: "#e8f5e9",
      0.4: "#a5d6a7",
      0.6: "#66bb6a",
      0.8: "#2e7d32",
      1.0: "#1b5e20",
    },
  }).addTo(map);
}

function refreshPins() {
  clearPins();
  if (!pinsEnabled || !pinsData?.pins?.length || !layerGroup) return;

  const markers = [];
  for (const pin of pinsData.pins) {
    const code = String(pin.ibge);
    if (!visibleCodes.has(code)) continue;
    if (hasActiveFilter() && !inActiveSelection(code)) continue;
    const layer = featureByCode[code];
    if (!layer) continue;
    const center = layer.getBounds().getCenter();
    const marker = L.marker(center, {
      icon: pinIcon,
      riseOnHover: true,
      keyboard: true,
      title: `${pin.nome} (${pin.uf})`,
    });
    marker.bindTooltip(`${pin.nome} · ${pin.uf}`, {
      direction: "top",
      offset: [0, -18],
      className: "city-pin-tooltip",
    });
    marker.on("click", () => selectMunicipio(code, { fly: true }));
    markers.push(marker);
  }

  if (!markers.length) return;
  pinLayer = L.layerGroup(markers).addTo(map);
}

function sumVolumes(codes) {
  let total = 0;
  let withVol = 0;
  for (const code of codes) {
    const v = volumeOf(code);
    if (v > 0) {
      total += v;
      withVol += 1;
    }
  }
  return { total, withVol };
}

function refreshVolumeMax(codes) {
  let max = 0;
  for (const code of codes) {
    const v = volumeOf(code);
    if (v > max) max = v;
  }
  volumeMaxActive = max;
}

async function loadExcludedCodes() {
  if (excludedCodes.size) return excludedCodes;
  try {
    const res = await fetch("data/excluidos-rio-verde.json");
    if (!res.ok) return excludedCodes;
    const data = await res.json();
    for (const code of data.codes || []) excludedCodes.add(String(code));
  } catch (err) {
    console.warn("Lista de exclusão Rio Verde indisponível", err);
  }
  return excludedCodes;
}

function isExcluded(code) {
  return excludedCodes.has(String(code));
}

function codesForDistrito(dist) {
  return (distritoData?.byDistrito?.[dist] || [])
    .map(String)
    .filter((c) => visibleCodes.has(c));
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function groupDistritosByBase(names) {
  const byBase = new Map();
  for (const name of names) {
    const base = baseOfDistrito(name);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(name);
  }
  for (const list of byBase.values()) {
    list.sort((a, b) => a.localeCompare(b, "pt-BR"));
  }
  return byBase;
}

function codesForDistritoGroup(names) {
  const set = new Set();
  for (const name of names) {
    for (const code of codesForDistrito(name)) set.add(code);
  }
  return [...set];
}

function volumeForDistritoGroup(names) {
  let total = 0;
  for (const name of names) {
    total += Number(diagnoseData?.byDistrito?.[name]?.volumeTotal || 0);
  }
  return total;
}

function updateDistritoSelectedLabel() {
  if (!els.distritoSelected) return;
  const n = currentDistritos.size;
  if (!n) {
    els.distritoSelected.hidden = true;
    els.distritoSelected.textContent = "";
    return;
  }
  const bases = [
    ...new Set([...currentDistritos].map((d) => baseOfDistrito(d))),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  els.distritoSelected.hidden = false;
  els.distritoSelected.textContent =
    bases.length === 1
      ? `1 selecionado`
      : `${bases.length} selecionados`;
}

function refreshDistritoOptions() {
  const previous = new Set(
    [...currentDistritos].filter((d) => distritoMatchesMarca(d))
  );
  const options = new Set();

  if (distritoData?.byDistrito) {
    for (const [dist, codes] of Object.entries(distritoData.byDistrito)) {
      if (!distritoMatchesMarca(dist)) continue;
      const hits = codes.filter((code) => visibleCodes.has(String(code)));
      if (hits.length) options.add(dist);
    }
  }

  const sortedNames = [...options].sort((a, b) => a.localeCompare(b, "pt-BR"));
  currentDistritos = new Set([...previous].filter((d) => options.has(d)));

  const byBase = groupDistritosByBase(sortedNames);
  const sortedBases = [...byBase.keys()].sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

  els.distritoFilter.innerHTML = sortedBases
    .map((base) => {
      const names = byBase.get(base) || [];
      const n = codesForDistritoGroup(names).length;
      const colors = colorForDistritoBase(base);
      const checked = names.some((d) => currentDistritos.has(d))
        ? "checked"
        : "";
      const diagVol = volumeForDistritoGroup(names);
      const volLabel = diagVol > 0 ? ` · vol. ${formatVolume(diagVol)}` : "";
      const marcaHint =
        !currentMarca && names.length > 1
          ? ` · ${names.map((d) => marcaOfName(d) || "?").join("/")}`
          : "";
      const safeBase = escapeHtml(base);
      const safeNames = escapeHtml(names.join("|"));
      const label = currentMarca ? `${safeBase}-${currentMarca}` : safeBase;
      return `<label class="distrito-check"><input type="checkbox" value="${safeBase}" data-names="${safeNames}" ${checked}/><span class="distrito-check__swatch" style="background:${colors.soft};border-color:${colors.stroke}"></span><span>${label} (${n}${marcaHint}${volLabel})</span></label>`;
    })
    .join("");

  updateDistritoSelectedLabel();
  refreshDistritoLegend(
    hasDistritoSelection()
      ? [...currentDistritos].sort((a, b) => a.localeCompare(b, "pt-BR"))
      : sortedNames
  );
}

function readDistritoSelectionFromUi() {
  const next = new Set();
  els.distritoFilter
    .querySelectorAll('input[type="checkbox"]:checked')
    .forEach((el) => {
      const raw = el.getAttribute("data-names") || el.value;
      for (const name of raw.split("|")) {
        if (name) next.add(name);
      }
    });
  currentDistritos = next;
  updateDistritoSelectedLabel();
}

function marcaLabel(marca) {
  if (marca === "AG") return "Agroceres";
  if (marca === "AS") return "Agroeste";
  if (marca === "DKB") return "Dekalb";
  return "";
}

function refreshDistritoLegend(distritoNames) {
  if (!els.legendDistritos) return;

  const names = (distritoNames || []).filter((name) => {
    if (!currentMarca) return true;
    return marcaOfName(name) === currentMarca;
  });

  const byBase = new Map();
  for (const name of names) {
    const base = baseOfDistrito(name);
    if (!byBase.has(base)) byBase.set(base, colorForDistritoBase(base));
  }

  const items = [...byBase.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], "pt-BR")
  );

  if (!items.length) {
    els.legendDistritos.innerHTML =
      '<span class="legend__item">Nenhum distrito no filtro atual</span>';
    return;
  }

  const suffix = currentMarca ? ` (${marcaLabel(currentMarca)})` : "";
  els.legendDistritos.innerHTML =
    (suffix
      ? `<span class="legend__item" style="width:100%;font-weight:600;color:var(--ink)">Distritos${suffix}</span>`
      : "") +
    items
      .map(
        ([base, colors]) =>
          `<span class="legend__item"><span class="legend__swatch" style="background:${colors.soft};border-color:${colors.stroke}"></span>${base}${currentMarca ? "-" + currentMarca : ""}</span>`
      )
      .join("");
}

function activeCodes() {
  if (hasDistritoSelection()) {
    const set = new Set();
    for (const dist of currentDistritos) {
      for (const c of codesForDistrito(dist)) {
        if (featureByCode[c]) set.add(c);
      }
    }
    return [...set];
  }

  if (currentMarca) {
    const set = new Set();
    for (const [dist, codes] of Object.entries(distritoData?.byDistrito || {})) {
      if (!distritoMatchesMarca(dist)) continue;
      for (const c of codes) {
        const code = String(c);
        if (visibleCodes.has(code) && featureByCode[code]) set.add(code);
      }
    }
    return [...set];
  }

  return [...visibleCodes].filter((c) => featureByCode[c]);
}

function applySecondaryFilters({ fit = true } = {}) {
  selectedCode = null;
  els.detailEmpty.hidden = false;
  els.detailGrid.hidden = true;

  if (!layerGroup) return;

  // Atualiza legenda conforme seleção (ou todos da marca)
  const legendNames = hasDistritoSelection()
    ? [...currentDistritos]
    : [
        ...els.distritoFilter.querySelectorAll('input[type="checkbox"]'),
      ].map((el) => el.value);
  refreshDistritoLegend(legendNames);

  refreshHeatMax();
  layerGroup.setStyle(styleFeature);
  refreshPins();
  refreshHeat();

  const codes = activeCodes();
  const parts = [];
  parts.push(stateSelectionLabel());
  if (currentMarca) parts.push(marcaLabel(currentMarca) || currentMarca);
  const selectedBases = hasDistritoSelection()
    ? [...new Set([...currentDistritos].map((d) => baseOfDistrito(d)))].sort(
        (a, b) => a.localeCompare(b, "pt-BR")
      )
    : [];
  if (selectedBases.length) {
    parts.push(
      selectedBases.length === 1
        ? selectedBases[0]
        : `${selectedBases.length} distritos`
    );
  }

  const label = parts.join(" · ");
  els.count.textContent = codes.length.toLocaleString("pt-BR");
  els.uf.textContent = selectedBases.length
    ? selectedBases.length === 1
      ? selectedBases[0]
      : `${selectedBases.length} distritos`
    : currentMarca
      ? marcaLabel(currentMarca) || currentMarca
      : stateSelectionLabel();

  refreshVolumeMax(codes);
  const volSum = sumVolumes(codes);
  if (els.volume) {
    els.volume.textContent =
      volSum.withVol > 0
        ? `${formatVolume(volSum.total)} (${volSum.withVol.toLocaleString("pt-BR")} mun.)`
        : "—";
  }

  els.badge.textContent = `${label} · ${codes.length.toLocaleString("pt-BR")} municípios` +
    (volSum.withVol
      ? ` · vol. ${formatVolume(volSum.total)}`
      : "");

  if (fit && codes.length) {
    if (hasActiveFilter()) {
      const group = L.featureGroup(codes.map((c) => featureByCode[c]));
      map.fitBounds(group.getBounds(), { padding: [28, 28] });
    } else {
      map.fitBounds(layerGroup.getBounds(), { padding: [24, 24] });
    }
  }
}

function setMarca(marca) {
  currentMarca = marca || "";
  els.marcaBtns.forEach((btn) => {
    btn.classList.toggle("is-active", (btn.dataset.marca || "") === currentMarca);
  });
  refreshDistritoOptions();
  applySecondaryFilters({ fit: true });
  renderResults(els.search.value);
}

async function loadStates() {
  const token = ++loadToken;
  const keys = activeStateKeys();
  selectedCode = null;
  featureByCode = {};
  nameByCode = {};
  metaByCode = {};
  visibleCodes = new Set();

  const label = stateSelectionLabel();
  els.badge.textContent = `Carregando ${label}…`;
  els.count.textContent = "…";
  els.uf.textContent = label;
  els.detailEmpty.hidden = false;
  els.detailGrid.hidden = true;
  els.search.value = "";
  els.results.hidden = true;
  els.results.innerHTML = "";
  syncStateButtons();

  clearPins();
  clearHeat();
  if (layerGroup) {
    map.removeLayer(layerGroup);
    layerGroup = null;
  }

  try {
    await Promise.all([
      loadDistritoData(),
      loadExcludedCodes(),
      loadDiagnoseData(),
      loadPinsData(),
      loadVendasHeatData(),
    ]);
    const packs = await Promise.all(keys.map((k) => fetchState(k)));
    if (token !== loadToken) return;

    const features = [];
    for (const pack of packs) {
      for (const [code, nome] of Object.entries(pack.names)) {
        if (isExcluded(code)) continue;
        nameByCode[code] = nome;
        metaByCode[code] = { nome, state: pack.theme };
        visibleCodes.add(String(code));
      }
      for (const feature of pack.geo.features || []) {
        const code = String(feature.properties?.codarea || "");
        if (isExcluded(code)) continue;
        features.push(feature);
      }
    }

    const geo = { type: "FeatureCollection", features };
    layerGroup = L.geoJSON(geo, {
      style: styleFeature,
      onEachFeature,
    }).addTo(map);

    refreshDistritoOptions();
    refreshCanalOptions();
    applySecondaryFilters({ fit: true });
  } catch (err) {
    if (token !== loadToken) return;
    console.error(err);
    els.badge.textContent = "Erro ao carregar malha/distritos.";
    els.count.textContent = "—";
  }
}

function normalize(text) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function renderResults(query) {
  const q = normalize(query.trim());
  if (!q) {
    els.results.hidden = true;
    els.results.innerHTML = "";
    return;
  }

  const hits = Object.entries(metaByCode)
    .filter(([code, meta]) => {
      if (hasActiveFilter() && !inActiveSelection(code)) return false;
      const distText = relevantDistritos(code).join(" ");
      return (
        normalize(meta.nome).includes(q) || normalize(distText).includes(q)
      );
    })
    .sort((a, b) => a[1].nome.localeCompare(b[1].nome, "pt-BR"))
    .slice(0, 12);

  if (!hits.length) {
    els.results.hidden = false;
    els.results.innerHTML =
      '<li><button type="button" disabled>Nenhum município encontrado</button></li>';
    return;
  }

  els.results.hidden = false;
  els.results.innerHTML = hits
    .map(([code, meta]) => {
      const dists = relevantDistritos(code);
      const extra = dists.length ? ` · ${dists[0]}` : "";
      const vol = volumeOf(code);
      const volExtra = vol > 0 ? ` · ${formatVolume(vol)}` : "";
      const label = `${meta.nome} (${meta.state.short})${extra}${volExtra}`;
      return `<li><button type="button" data-code="${code}">${label}</button></li>`;
    })
    .join("");
}

els.segBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    toggleStateSelection(btn.dataset.state);
  });
});

els.marcaBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.marca || "";
    if (next !== currentMarca) setMarca(next);
  });
});

els.distritoFilter.addEventListener("change", () => {
  readDistritoSelectionFromUi();
  applySecondaryFilters({ fit: true });
  renderResults(els.search.value);
});

els.distritoAll?.addEventListener("click", () => {
  els.distritoFilter
    .querySelectorAll('input[type="checkbox"]')
    .forEach((el) => {
      el.checked = true;
    });
  readDistritoSelectionFromUi();
  applySecondaryFilters({ fit: true });
  renderResults(els.search.value);
});

els.distritoNone?.addEventListener("click", () => {
  els.distritoFilter
    .querySelectorAll('input[type="checkbox"]')
    .forEach((el) => {
      el.checked = false;
    });
  currentDistritos = new Set();
  updateDistritoSelectedLabel();
  applySecondaryFilters({ fit: true });
  renderResults(els.search.value);
});

els.search.addEventListener("input", () => renderResults(els.search.value));

els.results.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-code]");
  if (!btn) return;
  selectMunicipio(btn.dataset.code);
  els.search.value = metaByCode[btn.dataset.code]?.nome || "";
  els.results.hidden = true;
});

if (els.heatToggle) {
  heatEnabled = els.heatToggle.checked;
  els.heatToggle.addEventListener("change", () => {
    heatEnabled = els.heatToggle.checked;
    if (layerGroup) {
      refreshHeatMax();
      layerGroup.setStyle(styleFeature);
    }
    refreshHeat();
  });
}

if (els.pinsToggle) {
  pinsEnabled = els.pinsToggle.checked;
  els.pinsToggle.addEventListener("change", () => {
    pinsEnabled = els.pinsToggle.checked;
    refreshPins();
  });
}

els.canalFilter?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-canal]");
  if (!btn) return;
  toggleCanalSelection(btn.dataset.canal);
});

els.heatRank?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-heat-code]");
  if (!btn) return;
  selectMunicipio(btn.dataset.heatCode, { fly: true });
});

loadStates();
