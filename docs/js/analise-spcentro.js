const SCENARIO_LABEL = {
  espelhoDkb: "Espelho Dekalb",
  hibrido: "Híbrido (sugerido)",
  geografico: "Geográfico (4 distritos)",
};

const AG_ORDER = [
  "GUAIRA-AG",
  "SOROCABANA-AG",
  "S JOAO BOA VISTA-AG",
  "PASSOS-AG",
];

const SHORT = {
  "GUAIRA-AG": "Guaíra",
  "SOROCABANA-AG": "Sorocabana",
  "S JOAO BOA VISTA-AG": "S. João B. Vista",
  "PASSOS-AG": "Passos",
  "GUAIRA-AS": "Guaíra",
  "SOROCABANA-AS": "Sorocabana",
  "S JOAO BOA VISTA-AS": "S. João B. Vista",
  "PASSOS-AS": "Passos",
  "SP CENTRO-AS": "SP Centro",
  "GUAIRA-DKB": "Guaíra",
  "SOROCABANA-DKB": "Sorocabana",
  "S JOAO BOA VISTA-DKB": "S. João B. Vista",
  "PASSOS-DKB": "Passos",
};

let data = null;
let cmpData = null;
let scenario = "hibrido";
let potSource = "all";
let cmpDistrict = "GUAIRA";
let selectedCode = null;
const maps = {};
const layers = {};
const cmpMaps = {};
const cmpLayers = {};

const CMP_COLORS = {
  as: "#5a6b2f",
  dkb: "#2c4a7c",
  agBase: "#1f6b5a",
  agIncoming: "#9a4e1b",
  agBoth: "#7a3f4d",
  empty: "#e6e1d6",
};

function fmtNum(n) {
  const v = Number(n) || 0;
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function colorOf(key) {
  return data?.colors?.[key] || "#9aa39a";
}

function propForScenario(props) {
  if (scenario === "espelhoDkb") return props.espelhoDkb;
  if (scenario === "geografico") return props.geografico;
  return props.hibrido;
}

function shortLabel(name) {
  return SHORT[name] || name;
}

function makeMap(id) {
  const map = L.map(id, {
    zoomControl: true,
    attributionControl: false,
  }).setView([-21.6, -48.2], 7);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
  }).addTo(map);

  return map;
}

function styleBy(field) {
  return (feature) => {
    const props = feature.properties;
    const key = field === "proposta" ? propForScenario(props) : props[field];
    const selected = String(props.codarea) === selectedCode;
    return {
      color: selected ? "#111" : "#2a342e",
      weight: selected ? 2.2 : 0.6,
      opacity: 1,
      fillColor: colorOf(key),
      fillOpacity: selected ? 0.9 : 0.72,
    };
  };
}

function bindLayer(mapKey, field) {
  const geo = data.geojson;
  const layer = L.geoJSON(geo, {
    style: styleBy(field),
    onEachFeature(feature, lyr) {
      const p = feature.properties;
      lyr.on({
        mouseover(e) {
          e.target.setStyle({ weight: 1.8, fillOpacity: 0.9 });
          e.target.bringToFront();
        },
        mouseout(e) {
          layers[mapKey].resetStyle(e.target);
        },
        click() {
          selectMun(p.codarea, { fly: true });
        },
      });
      lyr.bindTooltip(
        () => {
          const dest =
            field === "proposta" ? propForScenario(p) : p[field];
          const potTxt =
            p.potTotal != null
              ? `<br/>Potencial: ${fmtNum(p.potTotal)} · AG: ${fmtNum(
                  p.agTotal || 0
                )}${
                  p.shareAgroceres != null ? ` (${p.shareAgroceres}%)` : ""
                }`
              : "";
          return `<strong>${p.nome}</strong><br/>${shortLabel(dest)}${potTxt}`;
        },
        { sticky: true }
      );
    },
  }).addTo(maps[mapKey]);

  layers[mapKey] = layer;
}

function refreshStyles() {
  for (const [key, field] of [
    ["as", "asDistrito"],
    ["dkb", "dkbDistrito"],
    ["ag", "proposta"],
  ]) {
    if (layers[key]) layers[key].setStyle(styleBy(field));
  }
}

function fitAll() {
  const bounds = layers.as?.getBounds();
  if (!bounds || !bounds.isValid()) return;
  for (const key of ["as", "dkb", "ag"]) {
    maps[key].fitBounds(bounds, { padding: [12, 12] });
  }
}

function renderKpis() {
  const n = data.municipioCount;
  const asSp = data.summaries.asDistrito["SP CENTRO-AS"] || 0;
  const el = document.getElementById("kpis");
  el.innerHTML = `
    <div class="kpi">
      <span class="kpi__label">Municípios SPCENTRO-AG</span>
      <span class="kpi__value">${n}</span>
      <p class="kpi__hint">Todos em São Paulo</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Ainda SP Centro na AS</span>
      <span class="kpi__value">${asSp}</span>
      <p class="kpi__hint">${n - asSp} já redistribuídos na Agroeste</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Distritos DKB usados</span>
      <span class="kpi__value">3</span>
      <p class="kpi__hint">Guaíra · Sorocabana · S. João — sem Passos</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Destinos AG na proposta</span>
      <span class="kpi__value">4</span>
      <p class="kpi__hint">Inclui Passos no cenário híbrido/geográfico</p>
    </div>
  `;
}

function countByScenario() {
  const counts = {};
  for (const f of data.geojson.features) {
    const key = propForScenario(f.properties);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function renderBars() {
  const counts = countByScenario();
  const total = data.municipioCount || 1;
  const host = document.getElementById("scenario-bars");
  host.innerHTML = AG_ORDER.map((key) => {
    const n = counts[key] || 0;
    const pct = Math.round((n / total) * 1000) / 10;
    return `
      <div class="bar-row">
        <span>${shortLabel(key)}</span>
        <div class="bar-row__track">
          <div class="bar-row__fill" style="width:${pct}%;background:${colorOf(
            key
          )}"></div>
        </div>
        <strong>${n}</strong>
      </div>
    `;
  }).join("");

  document.getElementById("map-ag-sub").textContent =
    SCENARIO_LABEL[scenario] || scenario;
  renderPotencial();
}

function metricSlice(block, metricName) {
  if (!block) {
    return { verao: 0, safrinha: 0, total: 0 };
  }
  const metric =
    metricName === "agroceres"
      ? block.agroceres || {}
      : block.potencial || block;

  if (potSource === "diagnose" || potSource === "arrastao") {
    const src = metric[potSource] || {};
    return {
      verao: src.verao || 0,
      safrinha: src.safrinha || 0,
      total: src.total || 0,
    };
  }
  return {
    verao: metric.verao || 0,
    safrinha: metric.safrinha || 0,
    total: metric.total || 0,
  };
}

function renderMetricBars(elId, rows, valueKey, total) {
  const safeTotal = total || 1;
  document.getElementById(elId).innerHTML = rows
    .map((r) => {
      const value = r[valueKey] || 0;
      const pct = Math.round((value / safeTotal) * 1000) / 10;
      return `<div class="bar-row">
        <span>${shortLabel(r.distrito)}</span>
        <div class="bar-row__track">
          <div class="bar-row__fill" style="width:${pct}%;background:${colorOf(
            r.distrito
          )}"></div>
        </div>
        <strong class="num">${fmtNum(value)}</strong>
      </div>`;
    })
    .join("");
}

function renderPotencial() {
  const pot = data.potencial;
  if (!pot?.gainsByScenario?.[scenario]) {
    document.getElementById("pot-hint").textContent =
      "Potencial ainda não carregado nesta análise.";
    return;
  }

  const gains = pot.gainsByScenario[scenario];
  const rows = AG_ORDER.map((d) => {
    const potM = metricSlice(gains[d], "potencial");
    const agM = metricSlice(gains[d], "agroceres");
    const share =
      potM.total > 0 ? Math.round((1000 * agM.total) / potM.total) / 10 : null;
    return {
      distrito: d,
      cidades: gains[d]?.cidades || 0,
      potVerao: potM.verao,
      potSafrinha: potM.safrinha,
      potTotal: potM.total,
      agVerao: agM.verao,
      agSafrinha: agM.safrinha,
      agTotal: agM.total,
      share,
    };
  });

  const totalPot = rows.reduce((s, r) => s + r.potTotal, 0) || 1;
  const totalAg = rows.reduce((s, r) => s + r.agTotal, 0);
  const totalCidades = rows.reduce((s, r) => s + r.cidades, 0);
  const shareAll =
    totalPot > 0 ? Math.round((1000 * totalAg) / totalPot) / 10 : null;

  const cov = pot.coverage || {};
  document.getElementById("pot-kpis").innerHTML = `
    <div class="kpi">
      <span class="kpi__label">Potencial (P) redistribuído</span>
      <span class="kpi__value">${fmtNum(totalPot)}</span>
      <p class="kpi__hint">${SCENARIO_LABEL[scenario]}</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Vendas Agroceres (Q)</span>
      <span class="kpi__value">${fmtNum(totalAg)}</span>
      <p class="kpi__hint">Volume AG nas cidades do SPCENTRO</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Share Agroceres</span>
      <span class="kpi__value">${shareAll == null ? "—" : shareAll + "%"}</span>
      <p class="kpi__hint">AG ÷ potencial no bloco redistribuído</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Cidades com volume</span>
      <span class="kpi__value">${cov.cidadesComVolume || "—"}/${cov.spcentroCidades || "—"}</span>
      <p class="kpi__hint">Diagnose + Arrastão cruzados</p>
    </div>
  `;

  const tbody = document.querySelector("#pot-table tbody");
  tbody.innerHTML = rows
    .map((r) => {
      return `<tr>
        <td>${chip(r.distrito)}</td>
        <td class="num">${r.cidades}</td>
        <td class="num">${fmtNum(r.potVerao)}</td>
        <td class="num">${fmtNum(r.potSafrinha)}</td>
        <td class="num"><strong>${fmtNum(r.potTotal)}</strong></td>
        <td class="num">${fmtNum(r.agVerao)}</td>
        <td class="num">${fmtNum(r.agSafrinha)}</td>
        <td class="num"><strong>${fmtNum(r.agTotal)}</strong></td>
        <td class="num">${r.share == null ? "—" : r.share + "%"}</td>
      </tr>`;
    })
    .join("");

  const totPotV = rows.reduce((s, r) => s + r.potVerao, 0);
  const totPotS = rows.reduce((s, r) => s + r.potSafrinha, 0);
  const totAgV = rows.reduce((s, r) => s + r.agVerao, 0);
  const totAgS = rows.reduce((s, r) => s + r.agSafrinha, 0);

  document.querySelector("#pot-table tfoot").innerHTML = `
    <tr>
      <td>Total</td>
      <td class="num">${totalCidades}</td>
      <td class="num">${fmtNum(totPotV)}</td>
      <td class="num">${fmtNum(totPotS)}</td>
      <td class="num">${fmtNum(totalPot)}</td>
      <td class="num">${fmtNum(totAgV)}</td>
      <td class="num">${fmtNum(totAgS)}</td>
      <td class="num">${fmtNum(totalAg)}</td>
      <td class="num">${shareAll == null ? "—" : shareAll + "%"}</td>
    </tr>`;

  renderMetricBars("pot-bars", rows, "potTotal", totalPot);
  renderMetricBars("ag-bars", rows, "agTotal", totalAg || 1);

  const srcLabel =
    potSource === "diagnose"
      ? "somente Diagnose (canais)"
      : potSource === "arrastao"
        ? "somente Arrastão (agricultores)"
        : "Diagnose + Arrastão";
  const excluded = (pot.excludedMunicipios || [])
    .map((m) => m.nome || m)
    .join(", ");
  document.getElementById("pot-hint").textContent =
    `Fonte: ${srcLabel}. Colunas G/M/P/Q da planilha. Share = Agroceres (Q) ÷ Volume total (P).` +
    (excluded ? ` Volume desconsiderado: ${excluded}.` : "");
}

function renderLegend(elId, keys) {
  const el = document.getElementById(elId);
  const present = keys.filter((k) =>
    data.geojson.features.some((f) => {
      if (elId === "legend-ag") return propForScenario(f.properties) === k;
      if (elId === "legend-as") return f.properties.asDistrito === k;
      return f.properties.dkbDistrito === k;
    })
  );
  el.innerHTML = present
    .map(
      (k) =>
        `<li><span class="legend__swatch" style="background:${colorOf(
          k
        )}"></span>${shortLabel(k)} (${
          elId === "legend-ag"
            ? countByScenario()[k] || 0
            : elId === "legend-as"
              ? data.summaries.asDistrito[k] || 0
              : data.summaries.dkbDistrito[k] || 0
        })</li>`
    )
    .join("");
}

function renderAllLegends() {
  renderLegend("legend-as", [
    "SP CENTRO-AS",
    "GUAIRA-AS",
    "SOROCABANA-AS",
    "S JOAO BOA VISTA-AS",
  ]);
  renderLegend("legend-dkb", [
    "GUAIRA-DKB",
    "SOROCABANA-DKB",
    "S JOAO BOA VISTA-DKB",
  ]);
  renderLegend("legend-ag", AG_ORDER);
}

function chip(name) {
  return `<span class="chip" style="background:${colorOf(name)}">${shortLabel(
    name
  )}</span>`;
}

function fillSelect(id, values) {
  const sel = document.getElementById(id);
  const current = sel.value;
  sel.innerHTML =
    `<option value="">Todos</option>` +
    values
      .map((v) => `<option value="${v}">${shortLabel(v)}</option>`)
      .join("");
  if ([...sel.options].some((o) => o.value === current)) sel.value = current;
}

function renderMunTable() {
  const q = document.getElementById("search").value.trim().toLowerCase();
  const fas = document.getElementById("filter-as").value;
  const fdkb = document.getElementById("filter-dkb").value;
  const fag = document.getElementById("filter-ag").value;

  const rows = data.municipios.filter((m) => {
    if (fas && m.asDistrito !== fas) return false;
    if (fdkb && m.dkbDistrito !== fdkb) return false;
    const prop =
      scenario === "espelhoDkb"
        ? m.espelhoDkb
        : scenario === "geografico"
          ? m.geografico
          : m.hibrido;
    if (fag && prop !== fag) return false;
    if (!q) return true;
    return (
      m.nome.toLowerCase().includes(q) || String(m.ibge).includes(q)
    );
  });

  const tbody = document.querySelector("#mun-table tbody");
  tbody.innerHTML = rows
    .map((m) => {
      const prop =
        scenario === "espelhoDkb"
          ? m.espelhoDkb
          : scenario === "geografico"
            ? m.geografico
            : m.hibrido;
      const pot = m.potencial || {};
      const ag = m.agroceres || {};
      const share =
        m.shareAgroceres != null
          ? `${m.shareAgroceres}%`
          : pot.total
            ? `${Math.round((1000 * (ag.total || 0)) / pot.total) / 10}%`
            : "—";
      return `
      <tr data-ibge="${m.ibge}" class="${
        String(m.ibge) === selectedCode ? "is-active" : ""
      }">
        <td>${m.nome}</td>
        <td>${chip(m.asDistrito)}</td>
        <td>${chip(m.dkbDistrito)}</td>
        <td>${chip(prop)}</td>
        <td class="num">${fmtNum(pot.total)}</td>
        <td class="num">${fmtNum(ag.total)}</td>
        <td class="num">${share}</td>
        <td>${m.kmPassos}</td>
      </tr>`;
    })
    .join("");

  document.getElementById("mun-count").textContent =
    `${rows.length} de ${data.municipioCount} municípios`;

  tbody.querySelectorAll("tr").forEach((tr) => {
    tr.addEventListener("click", () =>
      selectMun(tr.getAttribute("data-ibge"), { fly: true })
    );
  });
}

function selectMun(code, { fly = false } = {}) {
  selectedCode = String(code);
  const feature = data.geojson.features.find(
    (f) => String(f.properties.codarea) === selectedCode
  );
  const p = feature?.properties;
  const detail = document.getElementById("detail");
  if (!p) {
    detail.hidden = true;
    refreshStyles();
    return;
  }

  detail.hidden = false;
  document.getElementById("detail-nome").textContent = p.nome;
  document.getElementById("detail-ibge").textContent = p.codarea;
  document.getElementById("detail-as").innerHTML = chip(p.asDistrito);
  document.getElementById("detail-dkb").innerHTML = chip(p.dkbDistrito);
  document.getElementById("detail-ag").innerHTML = chip(propForScenario(p));
  document.getElementById("detail-km").textContent =
    `Distâncias às sedes — Barretos ${p.kmGuaira} km · Osvaldo Cruz ${p.kmSorocabana} km · S. João da Boa Vista ${p.kmSaoJoao} km · Passos ${p.kmPassos} km`;

  const potEl = document.getElementById("detail-pot");
  if (p.potTotal != null) {
    potEl.textContent =
      `Potencial (P) ${fmtNum(p.potTotal)} (V ${fmtNum(p.potVerao)} · S ${fmtNum(
        p.potSafrinha
      )}) · Agroceres (Q) ${fmtNum(p.agTotal || 0)} (V ${fmtNum(
        p.agVerao || 0
      )} · S ${fmtNum(p.agSafrinha || 0)})` +
      (p.shareAgroceres != null ? ` · share ${p.shareAgroceres}%` : "");
  } else {
    potEl.textContent = "";
  }

  refreshStyles();
  renderMunTable();

  if (fly && feature) {
    const layer = L.geoJSON(feature);
    const b = layer.getBounds();
    for (const key of ["as", "dkb", "ag"]) {
      maps[key].fitBounds(b, { maxZoom: 9, padding: [30, 30] });
    }
  }
}

function addCentroidMarkers() {
  const cents = data.targetCentroids || {};
  for (const [name, c] of Object.entries(cents)) {
    const sede = c.nome || shortLabel(name);
    const marker = L.circleMarker([c.lat, c.lon], {
      radius: 5,
      color: "#fff",
      weight: 1.5,
      fillColor: colorOf(name),
      fillOpacity: 1,
    }).bindTooltip(`Sede ${shortLabel(name)}: ${sede}`, { direction: "top" });
    marker.addTo(maps.ag);
  }
}

function onScenarioChange(next) {
  scenario = next;
  document.querySelectorAll("#scenario-seg .seg__btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.scenario === scenario);
  });
  renderBars();
  renderAllLegends();
  refreshStyles();
  fillSelect("filter-ag", AG_ORDER);
  renderMunTable();
  if (selectedCode) selectMun(selectedCode, { fly: false });
  renderComparativo();
}

function cmpScenarioBlock() {
  if (!cmpData) return null;
  return cmpData.districts[cmpDistrict]?.scenarios?.[scenario] || null;
}

function setToLookup(arr) {
  const o = Object.create(null);
  for (const c of arr || []) o[String(c)] = true;
  return o;
}

function clearCmpLayer(key) {
  if (cmpLayers[key]) {
    cmpMaps[key].removeLayer(cmpLayers[key]);
    cmpLayers[key] = null;
  }
}

function bindCmpLayer(mapKey, filterFn, styleFn, tipFn) {
  clearCmpLayer(mapKey);
  const layer = L.geoJSON(cmpData.geojson, {
    filter(feature) {
      return filterFn(String(feature.properties.codarea));
    },
    style(feature) {
      return styleFn(String(feature.properties.codarea), feature.properties);
    },
    onEachFeature(feature, lyr) {
      const p = feature.properties;
      lyr.bindTooltip(
        () => {
          const extra = tipFn ? tipFn(String(p.codarea)) : "";
          return `<strong>${p.nome}</strong>${extra}`;
        },
        { sticky: true }
      );
    },
  }).addTo(cmpMaps[mapKey]);
  cmpLayers[mapKey] = layer;
  return layer;
}

function fitCmpMaps() {
  const layer = cmpLayers.cmpAg || cmpLayers.cmpAs || cmpLayers.cmpDkb;
  if (!layer) return;
  const b = layer.getBounds();
  if (!b.isValid()) return;
  for (const key of ["cmpAs", "cmpAg", "cmpDkb"]) {
    cmpMaps[key].fitBounds(b, { padding: [16, 16] });
  }
}

function renderComparativo() {
  if (!cmpData) return;
  const dist = cmpData.districts[cmpDistrict];
  const block = cmpScenarioBlock();
  if (!dist || !block) return;

  document.getElementById("cmp-as-title").textContent = `${dist.label} · Agroeste (AS)`;
  document.getElementById("cmp-ag-title").textContent = `${dist.label} · Agroceres (AG)`;
  document.getElementById("cmp-dkb-title").textContent = `${dist.label} · Dekalb (DKB)`;
  document.getElementById("cmp-as-sub").textContent = dist.keys.as;
  document.getElementById("cmp-dkb-sub").textContent = dist.keys.dkb;
  document.getElementById("cmp-ag-sub").textContent =
    `${dist.keys.ag} · ${SCENARIO_LABEL[scenario]} · base ${block.agBaseCount} + ${block.onlyIncomingCount} novas`;

  document.getElementById("cmp-kpis").innerHTML = `
    <div class="kpi">
      <span class="kpi__label">Agroeste (AS)</span>
      <span class="kpi__value">${block.asCount}</span>
      <p class="kpi__hint">${dist.keys.as}</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">AG proposto</span>
      <span class="kpi__value">${block.agPropostoCount}</span>
      <p class="kpi__hint">base ${block.agBaseCount} + ${block.onlyIncomingCount} do SPCENTRO</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Dekalb (DKB)</span>
      <span class="kpi__value">${block.dkbCount}</span>
      <p class="kpi__hint">${dist.keys.dkb}</p>
    </div>
    <div class="kpi">
      <span class="kpi__label">Já estavam no AG</span>
      <span class="kpi__value">${block.alreadyInAgCount}</span>
      <p class="kpi__hint">SPCENTRO que já pertenciam a este AG</p>
    </div>
  `;

  const asSet = setToLookup(block.as);
  const dkbSet = setToLookup(block.dkb);
  const baseSet = setToLookup(block.agBase);
  const inSet = setToLookup(block.incoming);

  bindCmpLayer(
    "cmpAs",
    (code) => asSet[code],
    () => ({
      color: "#243d36",
      weight: 0.55,
      fillColor: CMP_COLORS.as,
      fillOpacity: 0.72,
    }),
    () => ` · ${dist.keys.as}`
  );
  bindCmpLayer(
    "cmpDkb",
    (code) => dkbSet[code],
    () => ({
      color: "#243d36",
      weight: 0.55,
      fillColor: CMP_COLORS.dkb,
      fillOpacity: 0.72,
    }),
    () => ` · ${dist.keys.dkb}`
  );
  bindCmpLayer(
    "cmpAg",
    (code) => baseSet[code] || inSet[code],
    (code) => {
      const inBase = !!baseSet[code];
      const inIn = !!inSet[code];
      let fill = CMP_COLORS.agBase;
      if (inBase && inIn) fill = CMP_COLORS.agBoth;
      else if (inIn) fill = CMP_COLORS.agIncoming;
      return {
        color: "#243d36",
        weight: inIn ? 1.1 : 0.55,
        fillColor: fill,
        fillOpacity: 0.78,
      };
    },
    (code) => {
      const inBase = !!baseSet[code];
      const inIn = !!inSet[code];
      if (inBase && inIn) return " · base + SPCENTRO";
      if (inIn) return " · entra do SPCENTRO";
      if (inBase) return " · já era AG";
      return "";
    }
  );

  document.getElementById("legend-cmp-as").innerHTML =
    `<li><span class="legend__swatch" style="background:${CMP_COLORS.as}"></span>${dist.keys.as} (${block.asCount})</li>`;
  document.getElementById("legend-cmp-dkb").innerHTML =
    `<li><span class="legend__swatch" style="background:${CMP_COLORS.dkb}"></span>${dist.keys.dkb} (${block.dkbCount})</li>`;
  document.getElementById("legend-cmp-ag").innerHTML = `
    <li><span class="legend__swatch" style="background:${CMP_COLORS.agBase}"></span>Já era ${dist.keys.ag} (${block.onlyBaseCount})</li>
    <li><span class="legend__swatch" style="background:${CMP_COLORS.agIncoming}"></span>Entra do SPCENTRO (${block.onlyIncomingCount})</li>
    <li><span class="legend__swatch" style="background:${CMP_COLORS.agBoth}"></span>SPCENTRO que já era AG (${block.alreadyInAgCount})</li>
  `;

  const nameByCode = Object.create(null);
  for (const f of cmpData.geojson.features) {
    nameByCode[String(f.properties.codarea)] = f.properties.nome;
  }
  const already = setToLookup(block.alreadyInAg);
  const incomingSorted = [...block.incoming].sort((a, b) =>
    (nameByCode[a] || a).localeCompare(nameByCode[b] || b, "pt-BR")
  );
  document.getElementById("cmp-incoming-hint").textContent =
    `${incomingSorted.length} cidades do SPCENTRO-AG vão para ${dist.keys.ag} no cenário ${SCENARIO_LABEL[scenario]}.`;
  document.querySelector("#cmp-incoming-table tbody").innerHTML = incomingSorted
    .map((code) => {
      return `<tr>
        <td>${nameByCode[code] || code}</td>
        <td class="num">${code}</td>
        <td>${already[code] ? "Sim" : "Não"}</td>
      </tr>`;
    })
    .join("");

  fitCmpMaps();
}

function initComparativoMaps() {
  cmpMaps.cmpAs = makeMap("map-cmp-as");
  cmpMaps.cmpAg = makeMap("map-cmp-ag");
  cmpMaps.cmpDkb = makeMap("map-cmp-dkb");

  let syncing = false;
  for (const key of ["cmpAs", "cmpAg", "cmpDkb"]) {
    cmpMaps[key].on("moveend", () => {
      if (syncing) return;
      syncing = true;
      const c = cmpMaps[key].getCenter();
      const z = cmpMaps[key].getZoom();
      for (const other of ["cmpAs", "cmpAg", "cmpDkb"]) {
        if (other === key) continue;
        cmpMaps[other].setView(c, z, { animate: false });
      }
      syncing = false;
    });
  }
}

async function main() {
  const [res, cmpRes] = await Promise.all([
    fetch("data/spcentro-ag-analise.json"),
    fetch("data/spcentro-distrito-comparativo.json"),
  ]);
  data = await res.json();
  cmpData = await cmpRes.json();

  maps.as = makeMap("map-as");
  maps.dkb = makeMap("map-dkb");
  maps.ag = makeMap("map-ag");

  bindLayer("as", "asDistrito");
  bindLayer("dkb", "dkbDistrito");
  bindLayer("ag", "proposta");
  addCentroidMarkers();
  fitAll();

  initComparativoMaps();

  renderKpis();
  renderBars();
  renderAllLegends();
  const asKeys = Object.keys(data.summaries.asDistrito).sort();
  const dkbKeys = Object.keys(data.summaries.dkbDistrito).sort();
  fillSelect("filter-as", asKeys);
  fillSelect("filter-dkb", dkbKeys);
  fillSelect("filter-ag", AG_ORDER);
  renderMunTable();

  document.querySelectorAll("#scenario-seg .seg__btn").forEach((btn) => {
    btn.addEventListener("click", () => onScenarioChange(btn.dataset.scenario));
  });

  document.querySelectorAll("#pot-source-seg .seg__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      potSource = btn.dataset.potSource;
      document.querySelectorAll("#pot-source-seg .seg__btn").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.potSource === potSource);
      });
      renderPotencial();
    });
  });

  document.querySelectorAll("#cmp-district-seg .seg__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      cmpDistrict = btn.dataset.cmpDistrict;
      document.querySelectorAll("#cmp-district-seg .seg__btn").forEach((b) => {
        b.classList.toggle(
          "is-active",
          b.dataset.cmpDistrict === cmpDistrict
        );
      });
      renderComparativo();
    });
  });

  for (const id of ["search", "filter-as", "filter-dkb", "filter-ag"]) {
    document.getElementById(id).addEventListener("input", renderMunTable);
    document.getElementById(id).addEventListener("change", renderMunTable);
  }

  renderPotencial();
  renderComparativo();

  // sync pan lightly: when one map moves, others follow (debounced)
  let syncing = false;
  for (const key of ["as", "dkb", "ag"]) {
    maps[key].on("moveend", () => {
      if (syncing) return;
      syncing = true;
      const c = maps[key].getCenter();
      const z = maps[key].getZoom();
      for (const other of ["as", "dkb", "ag"]) {
        if (other === key) continue;
        maps[other].setView(c, z, { animate: false });
      }
      syncing = false;
    });
  }
}

main().catch((err) => {
  console.error(err);
  document.querySelector(".lede").textContent =
    "Não foi possível carregar data/spcentro-ag-analise.json. Suba o serve.ps1 e recarregue.";
});
