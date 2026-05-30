const data = window.APP_DATA;

const state = {
  district: "all",
  sort: "risk",
  selectedId: null,
  layers: {
    accident: true,
    radius: true,
  },
};

const map = L.map("map", { zoomControl: false }).setView([data.center.lat, data.center.lon], 12);
L.control.zoom({ position: "bottomright" }).addTo(map);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap",
}).addTo(map);

const candidateLayer = L.layerGroup().addTo(map);
const accidentLayer = L.layerGroup().addTo(map);
const radiusLayer = L.layerGroup().addTo(map);
const markers = new Map();

const els = {
  zones: document.querySelector("#metric-zones"),
  accidentSites: document.querySelector("#metric-accidents"),
  facilities: document.querySelector("#metric-facilities"),
  districtFilter: document.querySelector("#district-filter"),
  sortMode: document.querySelector("#sort-mode"),
  list: document.querySelector("#ranking-list"),
  listCount: document.querySelector("#list-count"),
  selectedRegion: document.querySelector("#selected-region"),
  selectedName: document.querySelector("#selected-name"),
  selectedScore: document.querySelector("#selected-score"),
  selectedAddress: document.querySelector("#selected-address"),
  detailRoad: document.querySelector("#detail-road"),
  detailCrosswalks: document.querySelector("#detail-crosswalks"),
  detailSignals: document.querySelector("#detail-signals"),
  detailSimilarity: document.querySelector("#detail-similarity"),
  nearCctv: document.querySelector("#near-cctv"),
  nearBumps: document.querySelector("#near-bumps"),
  nearParking: document.querySelector("#near-parking"),
  nearAccident: document.querySelector("#near-accident"),
  kakaoMapLink: document.querySelector("#kakao-map-link"),
  naverMapLink: document.querySelector("#naver-map-link"),
  reasonList: document.querySelector("#reason-list"),
  scoreBreakdown: document.querySelector("#score-breakdown"),
};

function colorForScore(score) {
  if (score >= 75) return "#d9473f";
  if (score >= 65) return "#e8872e";
  if (score >= 55) return "#d1a018";
  if (score >= 45) return "#248b5d";
  return "#2f6fd6";
}

function filteredCandidates() {
  const rows = data.candidates.filter((site) => state.district === "all" || site.region === state.district);
  const key = {
    risk: "riskScore",
    similarity: "similarityScore",
    pressure: "environmentPressure",
  }[state.sort];
  return [...rows].sort((a, b) => (b[key] || 0) - (a[key] || 0) || b.riskScore - a.riskScore);
}

function pointIcon(color, radius = 8) {
  return {
    radius,
    color: "#ffffff",
    weight: 2,
    fillColor: color,
    fillOpacity: 0.92,
  };
}

function renderMetrics() {
  els.zones.textContent = data.candidates.length.toLocaleString();
  els.accidentSites.textContent = data.sourceSummary.accidentSites.toLocaleString();
  const facilities = data.sourceSummary.crosswalks + data.sourceSummary.signals + data.sourceSummary.speedBumps + data.sourceSummary.schools;
  els.facilities.textContent = facilities.toLocaleString();
}

function renderFilters() {
  const districts = Object.keys(data.districtSummary).filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
  for (const district of districts) {
    const option = document.createElement("option");
    option.value = district;
    option.textContent = district;
    els.districtFilter.appendChild(option);
  }
}

function renderCandidates() {
  candidateLayer.clearLayers();
  markers.clear();
  for (const site of filteredCandidates()) {
    const marker = L.circleMarker([site.lat, site.lon], pointIcon(colorForScore(site.riskScore), 7 + site.riskScore / 20))
      .bindPopup(
        `<p class="popup-title">${site.name}</p>
         <p class="popup-meta">취약 점수 ${site.riskScore}점 · 패턴 유사도 ${site.similarityScore}점</p>`
      )
      .on("click", () => selectSite(site.id));
    marker.addTo(candidateLayer);
    markers.set(site.id, marker);
  }
}

function renderAccidents() {
  accidentLayer.clearLayers();
  if (!state.layers.accident) return;
  for (const site of data.accidentSites) {
    if (site.sido !== "대전광역시") continue;
    if (state.district !== "all" && !site.region.includes(state.district)) continue;
    L.circleMarker([site.lat, site.lon], pointIcon("#172033", 5))
      .bindPopup(`<p class="popup-title">${site.name}</p><p class="popup-meta">사고 ${site.accidents}건 · 사상자 ${site.casualties}명</p>`)
      .addTo(accidentLayer);
  }
}

function renderRadius(site) {
  radiusLayer.clearLayers();
  if (!site || !state.layers.radius) return;
  L.circle([site.lat, site.lon], {
    radius: data.radiusM || 300,
    color: colorForScore(site.riskScore),
    weight: 1,
    fillColor: colorForScore(site.riskScore),
    fillOpacity: 0.08,
  }).addTo(radiusLayer);
}

function renderRanking() {
  const sites = filteredCandidates();
  const previousOrder = renderRanking.previousOrder || [];
  const previousRankMap = new Map(previousOrder.map((id, index) => [id, index + 1]));
  const sortChanged = renderRanking.previousSort && renderRanking.previousSort !== state.sort;
  if (sortChanged) {
    renderRanking.rankChanges = new Map(
      sites.map((site, index) => {
        const previousRank = previousRankMap.get(site.id);
        if (!previousRank) return [site.id, 0];
        return [site.id, previousRank - (index + 1)];
      })
    );
    renderRanking.changeUntil = Date.now() + 2000;
  }
  const showChanges = renderRanking.changeUntil && Date.now() < renderRanking.changeUntil;
  els.listCount.textContent = `상위 ${Math.min(20, sites.length)}곳 / 전체 ${sites.length}곳`;
  els.list.innerHTML = "";
  sites.slice(0, 20).forEach((site, index) => {
    const change = showChanges ? renderRanking.rankChanges?.get(site.id) || 0 : null;
    const changeClass = change > 0 ? "up" : change < 0 ? "down" : "same";
    const changeText = change === null ? "" : change > 0 ? `▲${change}` : change < 0 ? `▼${Math.abs(change)}` : "-";
    const button = document.createElement("button");
    button.className = `rank-item ${site.id === state.selectedId ? "active" : ""}`;
    button.type = "button";
    button.innerHTML = `
      <span class="rank-no" style="background:${colorForScore(site.riskScore)}">${index + 1}</span>
      <span class="rank-copy">
        <strong>${site.name}</strong>
        <span>${site.region || "대전"} · 유사도 ${site.similarityScore} · 환경밀도 ${site.environmentPressure}</span>
      </span>
      ${changeText ? `<span class="rank-change ${changeClass}">${changeText}</span>` : ""}
      <span class="rank-score">${site.riskScore}</span>
    `;
    button.addEventListener("click", () => selectSite(site.id));
    els.list.appendChild(button);
  });
  renderRanking.previousOrder = sites.map((site) => site.id);
  renderRanking.previousSort = state.sort;
}

function selectSite(id) {
  state.selectedId = id;
  const site = data.candidates.find((item) => item.id === id);
  if (!site) return;

  const f = site.features;
  els.selectedRegion.textContent = `${site.region || "대전"} · ${site.facilityType || "보호구역"}`;
  els.selectedName.textContent = site.name;
  els.selectedAddress.textContent = site.address || "주소 정보 없음";
  els.selectedScore.textContent = site.riskScore;
  document.querySelector(".score-dial").style.borderColor = colorForScore(site.riskScore);
  document.querySelector(".score-dial").style.color = colorForScore(site.riskScore);

  els.detailRoad.textContent = site.roadWidth ? `${site.roadWidth}m` : "-";
  els.detailCrosswalks.textContent = `${f.crosswalks}개`;
  els.detailSignals.textContent = `${f.signals}개`;
  els.detailSimilarity.textContent = `${site.similarityScore}점`;
  els.nearCctv.textContent = `${f.cctv || 0}대`;
  els.nearBumps.textContent = `${f.speedBumps}개`;
  els.nearParking.textContent = `${f.parkingEnforcement || 0}곳`;
  els.nearAccident.textContent = site.nearestAccident ? `${site.nearestAccident.distance}m` : "-";
  els.kakaoMapLink.href = `https://map.kakao.com/link/map/${encodeURIComponent(site.name)},${site.lat},${site.lon}`;
  els.naverMapLink.href = `https://map.naver.com/v5/search/${encodeURIComponent(`${site.name} ${site.address || ""}`)}`;
  els.reasonList.innerHTML = site.reasons.map((reason) => `<li>${reason}</li>`).join("");

  const rows = [
    ["사고다발 패턴 유사도", site.similarityScore, 100, "전국 사고다발 보호구역의 평균 주변 환경과 얼마나 비슷한지 계산했습니다."],
    ["일반 보호구역 대비 환경밀도", site.environmentPressure, 100, "전국 일반 보호구역의 상위 25% 기준과 비교한 주변 시설 밀집도입니다."],
    ["관리시설 보완 신호", site.facilityGap, 20, "CCTV, 주정차 단속구간, 속도저감 시설 데이터의 공백을 반영했습니다."],
  ];
  els.scoreBreakdown.innerHTML = rows
    .map(([label, score, max, basis]) => {
      const width = Math.max(3, Math.min(100, (score / max) * 100));
      return `
        <div class="score-row">
          <div class="score-row-head"><strong>${label}</strong><span>${score}점</span></div>
          <div class="score-track"><span style="width:${width}%"></span></div>
          <p>${basis}</p>
        </div>
      `;
    })
    .join("");

  renderScoreBreakdownChart(site);
  renderRadarComparison(site);
  renderInspectionChecklist(site);
  renderRadius(site);
  renderRanking();
  markers.get(id)?.openPopup();
  map.flyTo([site.lat, site.lon], 16, { duration: 0.6 });
}

function renderScoreBreakdownChart(site) {
  const toPercent = (value, fallbackMax = 100) => {
    const number = Number(value) || 0;
    if (number <= 1) return Math.round(number * 100);
    if (fallbackMax !== 100) return Math.round(Math.min(100, (number / fallbackMax) * 100));
    return Math.round(Math.min(100, number));
  };
  const distance = site.nearestAccident?.distanceM ?? site.nearestAccident?.distance ?? 9999;
  const components = site.scoreComponents || {};
  const proximityScore = Math.round(components.proximity ?? (distance <= 300 ? 100 : distance <= 600 ? 60 : 30));
  const similarityText = (score) => {
    if (score >= 70) return "사고다발지 환경과 높은 유사성";
    if (score >= 50) return "사고다발지 환경과 중간 유사성";
    return "사고다발지 환경과 낮은 유사성";
  };
  const pressureText = (score) => {
    if (score >= 70) return "주변 보행·차량 혼재 환경이 복잡";
    if (score >= 50) return "주변 환경 혼재 수준 보통";
    return "주변 환경 혼재 수준 낮음";
  };
  const facilityGapText = (score) => {
    if (score >= 70) return "안전시설 보완 필요성 높음";
    if (score >= 50) return "안전시설 일부 보완 필요";
    return "안전시설 양호";
  };
  const barColor = colorForScore(site.riskScore);
  const similarityScore = Math.round(components.pattern ?? toPercent(site.similarityScore));
  const pressureScore = Math.round(components.environment ?? toPercent(site.environmentPressure));
  const facilityGapScore = Math.round(components.facilityNeed ?? toPercent(site.facilityGap, 20));
  const items = [
    {
      label: "사고다발 패턴 유사도",
      score: similarityScore,
      description: similarityText(similarityScore),
    },
    {
      label: "주변 환경 밀집도",
      score: pressureScore,
      description: pressureText(pressureScore),
    },
    {
      label: "시설 보완 필요도",
      score: facilityGapScore,
      description: facilityGapText(facilityGapScore),
    },
    {
      label: "사고다발지 인접성",
      score: proximityScore,
      description: site.nearestAccident ? `최근접 사고다발지와 약 ${distance}m 떨어져 있습니다.` : "",
    },
  ];

  els.scoreBreakdown.innerHTML = items
    .map(
      (item) => `
        <article class="breakdown-bar-card">
          <div class="breakdown-bar-head">
            <strong>${item.label}</strong>
            <span>${item.score}점</span>
          </div>
          <div class="breakdown-bar-track">
            <span class="breakdown-bar-fill" data-width="${item.score}" style="background:${barColor}"></span>
          </div>
          ${item.description ? `<p>${item.description}</p>` : ""}
        </article>
      `
    )
    .join("");

  requestAnimationFrame(() => {
    els.scoreBreakdown.querySelectorAll(".breakdown-bar-fill").forEach((bar) => {
      bar.style.width = `${bar.dataset.width}%`;
    });
  });
}

function renderInspectionChecklist(site) {
  let container = document.querySelector(".inspection-checklist");
  if (!container) {
    container = document.createElement("section");
    container.className = "inspection-checklist";
    document.querySelector(".inspector")?.appendChild(container);
  }

  const items = [
    "인도 또는 보행공간이 충분한가",
    "횡단보도 도색이 선명한가",
    "신호등/보행신호가 정상 작동하는가",
    "불법주정차가 시야를 가리지 않는가",
    "과속방지턱 또는 속도 저감 시설 상태가 양호한가",
    "CCTV 또는 단속시설 위치가 적절한가",
    "등하교 시간대 차량·보행 동선이 분리되는가",
  ];

  container.innerHTML = `
    <div class="section-title">
      <h3>현장 점검 체크리스트</h3>
      <button type="button" class="print-checklist">점검표 인쇄</button>
    </div>
    <div class="print-site-info">
      <strong>${site.name}</strong>
      <span>${site.address || "주소 정보 없음"}</span>
    </div>
    <div class="checklist-items">
      ${items
        .map(
          (item, index) => `
            <label class="checklist-item">
              <input type="checkbox" id="inspection-${index}" />
              <span>${item}</span>
            </label>
          `
        )
        .join("")}
    </div>
  `;

  container.querySelector(".print-checklist").addEventListener("click", () => {
    window.print();
  });
}

function renderRadarComparison(site) {
  const f = site.features || {};
  const metrics = [
    { label: "횡단보도", value: Number(f.crosswalks) || 0, average: Number(data.accidentPattern?.crosswalks?.mean) || 0 },
    { label: "신호등", value: Number(f.signals) || 0, average: Number(data.accidentPattern?.signals?.mean) || 0 },
    { label: "CCTV", value: Number(f.cctv) || 0, average: Number(data.accidentPattern?.cctv?.mean) || 0 },
    { label: "과속방지턱", value: Number(f.speedBumps) || 0, average: Number(data.accidentPattern?.speedBumps?.mean) || 0 },
  ];
  const normalize = (value, average) => {
    const mean = Number(average) || 0;
    if (mean <= 0) return 50;
    return Math.max(0, Math.min(150, Math.round(((Number(value) || 0) / mean) * 100)));
  };
  const pointFor = (index, value, radius = 100) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / metrics.length;
    const scaled = (value / 150) * radius;
    return [150 + Math.cos(angle) * scaled, 150 + Math.sin(angle) * scaled];
  };
  const polygonPoints = (values) => values.map((value, index) => pointFor(index, value).join(",")).join(" ");
  const axisLines = metrics
    .map((_, index) => {
      const [x, y] = pointFor(index, 100);
      return `<line x1="150" y1="150" x2="${x}" y2="${y}" class="radar-axis" />`;
    })
    .join("");
  const labels = metrics
    .map((metric, index) => {
      const [x, y] = pointFor(index, 118);
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" class="radar-label">${metric.label}</text>`;
    })
    .join("");
  const candidateValues = metrics.map((metric) => normalize(metric.value, metric.average));
  const accidentValues = metrics.map((metric) => normalize(metric.average, metric.average));
  const standardRows = metrics
    .map((metric, index) => {
      const averageText = metric.average ? metric.average.toFixed(2) : "-";
      return `<span>${metric.label}: 선택 ${metric.value} / 사고다발 평균 ${averageText} = ${candidateValues[index]}점</span>`;
    })
    .join("");
  const rings = [50, 100, 150]
    .map((value) => `<polygon points="${polygonPoints(Array(metrics.length).fill(value))}" class="radar-ring" />`)
    .join("");

  let container = document.querySelector(".radar-compare");
  if (!container) {
    container = document.createElement("section");
    container.className = "radar-compare";
    document.querySelector(".score-explain")?.insertAdjacentElement("afterend", container);
  }

  container.innerHTML = `
    <div class="section-title">
      <h3>환경 지표 비교</h3>
      <span>사고다발지 평균 대비</span>
    </div>
    <div class="radar-chart-wrap">
      <svg viewBox="0 0 300 300" role="img" aria-label="선택 후보지와 사고다발지 평균 환경 지표 비교 레이더 차트">
        ${rings}
        ${axisLines}
        <polygon points="${polygonPoints(accidentValues)}" class="radar-area accident" />
        <polygon points="${polygonPoints(candidateValues)}" class="radar-area candidate" />
        ${labels}
      </svg>
      <div class="radar-legend">
        <span><i class="candidate"></i>선택 후보지</span>
        <span><i class="accident"></i>사고다발지 평균</span>
      </div>
      <div class="radar-standard-list">
        <strong>기준: 사고다발지 평균값을 100점으로 환산, 150점에서 상한 처리</strong>
        ${standardRows}
      </div>
    </div>
  `;
}

function rerenderMap() {
  renderCandidates();
  renderAccidents();
  renderRanking();
  const current = data.candidates.find((site) => site.id === state.selectedId) || filteredCandidates()[0];
  if (current) selectSite(current.id);
}

document.querySelectorAll(".toggle").forEach((button) => {
  button.addEventListener("click", () => {
    const layer = button.dataset.layer;
    state.layers[layer] = !state.layers[layer];
    button.classList.toggle("active", state.layers[layer]);
    rerenderMap();
  });
});

els.districtFilter.addEventListener("change", (event) => {
  state.district = event.target.value;
  state.selectedId = filteredCandidates()[0]?.id || null;
  rerenderMap();
  const sites = filteredCandidates();
  if (sites.length) {
    const bounds = L.latLngBounds(sites.map((site) => [site.lat, site.lon]));
    map.fitBounds(bounds.pad(0.2));
  }
});

els.sortMode.addEventListener("change", (event) => {
  state.sort = event.target.value;
  rerenderMap();
});

renderMetrics();
renderFilters();
rerenderMap();

function closeOnboardingModal() {
  document.querySelector(".onboarding-overlay")?.remove();
}

function showOnboardingModal() {
  closeOnboardingModal();

  const overlay = document.createElement("div");
  overlay.className = "onboarding-overlay";
  overlay.innerHTML = `
    <section class="onboarding-modal" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <h2 id="onboarding-title">안내</h2>
      <p>
        이 점수는 사고 발생 예측이 아니라, 전국 사고다발 어린이보호구역 안에서
        반복적으로 나타난 환경 패턴과 대전 어린이보호구역의 반경 300m를 기준으로
        유사성을 계산한 현장 점검 우선순위입니다.
      </p>
      <button type="button" class="onboarding-confirm">확인</button>
    </section>
  `;

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      closeOnboardingModal();
    }
  });

  overlay.querySelector(".onboarding-confirm").addEventListener("click", () => {
    localStorage.setItem("onboarding_seen", "1");
    closeOnboardingModal();
  });

  document.body.appendChild(overlay);
}

function initOnboarding() {
  const replayButton = document.createElement("button");
  replayButton.type = "button";
  replayButton.className = "onboarding-replay";
  replayButton.textContent = "안내 다시 보기";
  replayButton.addEventListener("click", () => {
    localStorage.removeItem("onboarding_seen");
    showOnboardingModal();
  });
  document.body.appendChild(replayButton);

  if (!localStorage.getItem("onboarding_seen")) {
    showOnboardingModal();
  }
}

initOnboarding();
