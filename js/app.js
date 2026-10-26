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

const FILTERS = {
  all: {
    label: "Todos",
    keys: ALL_KEYS,
  },
  ...Object.fromEntries(
    ALL_KEYS.map((key) => [
      key,
      { label: STATES[key].label, keys: [key] },
    ])
  ),
};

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
  distritoFilter: document.getElementById("distrito-filter"),
  segBtns: [...document.querySelectorAll(".seg__btn[data-state]")],
  marcaBtns: [...document.querySelectorAll(".seg__btn[data-marca]")],
};

let currentFilter = "all";
let currentDistrito = "";
let currentMarca = "";
let layerGroup = null;
let nameByCode = {};
let metaByCode = {};
let featureByCode = {};
let selectedCode = null;
let visibleCodes = new Set();
let distritoData = null;
let excludedCodes = new Set();
const cache = {};
let loadToken = 0;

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

function distritoMatchesMarca(name) {
  if (!currentMarca) return true;
  return marcaOfName(name) === currentMarca;
}

function relevantDistritos(code) {
  return distritosOf(code).filter(distritoMatchesMarca);
}

function inActiveSelection(code) {
  const dists = relevantDistritos(code);
  if (currentDistrito) return dists.includes(currentDistrito);
  if (currentMarca) return dists.length > 0;
  return true;
}

function hasActiveFilter() {
  return Boolean(currentDistrito || currentMarca);
}

function styleFeature(feature) {
  const code = String(feature.properties.codarea);
  const selected = code === selectedCode;
  const theme = themeForFeature(feature);
  const active = inActiveSelection(code);
  const hasDistritoData = distritosOf(code).length > 0;

  if (hasActiveFilter() && !active) {
    return {
      color: "#9aa39a",
      weight: 0.3,
      opacity: 0.35,
      fillColor: "#d8d5cc",
      fillOpacity: 0.12,
    };
  }

  return {
    color: selected ? theme.color : "#243d36",
    weight: selected ? 2.2 : hasActiveFilter() ? 1.1 : 0.45,
    opacity: 1,
    fillColor: selected
      ? theme.color
      : hasActiveFilter()
        ? theme.color
        : hasDistritoData
          ? theme.soft
          : "#ece8df",
    fillOpacity: selected
      ? 0.78
      : hasActiveFilter()
        ? 0.7
        : hasDistritoData
          ? 0.58
          : 0.28,
  };
}

function highlight(e) {
  const layer = e.target;
  const code = String(layer.feature.properties.codarea);
  if (code === selectedCode) return;
  if (hasActiveFilter() && !inActiveSelection(code)) return;
  layer.setStyle({
    weight: 1.6,
    fillOpacity: 0.82,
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
  layer.bindTooltip(`${nome} · ${state.short}${distLabel}`, {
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
  return distritoData;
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

function refreshDistritoOptions() {
  const previous = currentDistrito;
  const options = new Set();

  if (distritoData?.byDistrito) {
    for (const [dist, codes] of Object.entries(distritoData.byDistrito)) {
      if (!distritoMatchesMarca(dist)) continue;
      const hits = codes.filter((code) => visibleCodes.has(String(code)));
      if (hits.length) options.add(dist);
    }
  }

  const sorted = [...options].sort((a, b) => a.localeCompare(b, "pt-BR"));
  els.distritoFilter.innerHTML =
    `<option value="">Todos os distritos</option>` +
    sorted
      .map((d) => {
        const n = codesForDistrito(d).length;
        return `<option value="${d.replace(/"/g, "&quot;")}">${d} (${n})</option>`;
      })
      .join("");

  if (previous && options.has(previous)) {
    els.distritoFilter.value = previous;
    currentDistrito = previous;
  } else {
    els.distritoFilter.value = "";
    currentDistrito = "";
  }
}

function activeCodes() {
  if (currentDistrito) {
    return codesForDistrito(currentDistrito).filter((c) => featureByCode[c]);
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
  currentDistrito = els.distritoFilter.value || "";
  selectedCode = null;
  els.detailEmpty.hidden = false;
  els.detailGrid.hidden = true;

  if (!layerGroup) return;

  layerGroup.setStyle(styleFeature);

  const codes = activeCodes();
  const parts = [];
  if (currentFilter === "all") parts.push("Todos");
  else parts.push(STATES[currentFilter]?.short || currentFilter);
  if (currentMarca) parts.push(currentMarca);
  if (currentDistrito) parts.push(currentDistrito);

  const label = parts.join(" · ");
  els.count.textContent = codes.length.toLocaleString("pt-BR");
  els.uf.textContent =
    currentDistrito ||
    currentMarca ||
    (currentFilter === "all" ? "Todos" : STATES[currentFilter]?.short || currentFilter);
  els.badge.textContent = `${label} · ${codes.length.toLocaleString("pt-BR")} municípios`;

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

async function loadFilter(key) {
  const token = ++loadToken;
  currentFilter = key;
  selectedCode = null;
  featureByCode = {};
  nameByCode = {};
  metaByCode = {};
  visibleCodes = new Set();

  const filter = FILTERS[key];
  els.badge.textContent = `Carregando ${filter.label}…`;
  els.count.textContent = "…";
  els.uf.textContent =
    key === "all" ? "Todos" : STATES[key]?.short || filter.label;
  els.detailEmpty.hidden = false;
  els.detailGrid.hidden = true;
  els.search.value = "";
  els.results.hidden = true;
  els.results.innerHTML = "";

  els.segBtns.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.state === key);
  });

  if (layerGroup) {
    map.removeLayer(layerGroup);
    layerGroup = null;
  }

  try {
    await Promise.all([loadDistritoData(), loadExcludedCodes()]);
    const packs = await Promise.all(filter.keys.map((k) => fetchState(k)));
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
      const dists = distritosOf(code);
      const extra = dists.length ? ` · ${dists[0]}` : "";
      const label = `${meta.nome} (${meta.state.short})${extra}`;
      return `<li><button type="button" data-code="${code}">${label}</button></li>`;
    })
    .join("");
}

els.segBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.state !== currentFilter) loadFilter(btn.dataset.state);
  });
});

els.marcaBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.marca || "";
    if (next !== currentMarca) setMarca(next);
  });
});

els.distritoFilter.addEventListener("change", () => {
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

loadFilter("all");
