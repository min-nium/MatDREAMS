"use strict";
// Color reference values are computed once from all 118 elements, never a filter subset.
function matdreamsElementColor(element, count, denominator) {
  const p = element.color_parameters || {}, n = Number(count), N = Number(denominator);
  if (!Number.isInteger(n) || !Number.isInteger(N) || n < 0 || n > N) throw new Error("Expected integer counts with 0 <= paper_count <= corpus denominator");
  const ratio = N > 0 ? Math.log1p(n) / Math.log1p(N) : 0;
  const missing = p.missing === true || p.hue == null;
  const round = value => Number(value.toFixed(6));
  const hue = n === 0 ? 0 : missing ? null : round(p.hue);
  const saturation = missing || n === 0 ? 0 : round(85 * ratio);
  const lightness = n === 0 ? 92 : missing ? 88 : round(p.lightness);
  const h = (hue || 0) / 360, s = saturation / 100, l = lightness / 100;
  const a = s * Math.min(l, 1-l);
  const channel = k => { const x = (k + h * 12) % 12; return l - a * Math.max(-1, Math.min(x-3, 9-x, 1)); };
  const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const luminance = .2126 * linear(channel(0)) + .7152 * linear(channel(8)) + .0722 * linear(channel(4));
  const black = (luminance + .05) / .05, white = 1.05 / (luminance + .05);
  return {hue, saturation, lightness, css: `hsl(${(hue || 0).toFixed(6)}, ${saturation.toFixed(6)}%, ${lightness.toFixed(6)}%)`, foreground: black >= white ? "#000000" : "#ffffff", contrast_ratio: Math.max(black, white), missing, hatch:missing, normalized_frequency: ratio, paper_count:n, denominator:N, color_family:element.color_family, condition_dependent:element.melting_point?.status==="condition_dependent"};
}
window.MatdreamsElementColor = matdreamsElementColor;
function matdreamsFrequencyTicks(denominator) {
  if (!Number.isInteger(denominator) || denominator < 0) return [];
  if (denominator <= 6) return Array.from({length:denominator+1},(_,n)=>n);
  return [...new Set(Array.from({length:6},(_,i)=>Math.round(Math.expm1(Math.log1p(denominator)*i/5))))].sort((a,b)=>a-b);
}
window.MatdreamsFrequencyTicks = matdreamsFrequencyTicks;
function initializeMatdreamsChart() {
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  const TYPES = ["Composition", "Processing", "State", "Property", "Performance"];
  const TYPE_KO = { Composition: "조성", Processing: "공정", State: "상태", Property: "물성", Performance: "성능", Other: "기타 맥락" };
  const COLORS = { Composition: "#76d9d3", Processing: "#8aa9e8", State: "#ba9ce4", Property: "#e3b777", Performance: "#eb99a3", Other: "#a1adb6" };
  const state = { view: "instances", path: null, concepts: new Map(), audits: new Map(), packets: new Map(), paths: new Map(), graph: null, nodes: new Map(), edges: new Map(), evidence: new Map(), sources: new Map(), specimens: new Map(), conditions: new Map(), mode: "beginner", selected: null, filtered: [], filteredEdges: [], positions: new Map(), tx: 20, ty: 40, scale: 1, bounds: { width: 1200, height: 500 }, drag: null };
  let emptyInspector = $("inspectorContent").innerHTML;
  const composition = {selected: new Set(), mode: "AND", elements: new Map(), index: null, reference: null, matches: [], paperIDs: new Set(), focus: "W"};
  const records = (v) => Array.isArray(v) ? v : Object.entries(v || {}).map(([id, item]) => typeof item === "object" && item ? { id, ...item } : { id, value: item });
  const ids = (v) => v == null ? [] : Array.isArray(v) ? v : [v];
  const clean = (v) => v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  const escaped = (v) => clean(v).replace(/[&<>"']/g, (s) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[s]));
  const isProvisional = (r) => !["accepted", "human_accepted", "validated", "verified"].includes(String(r.status || "provisional").toLowerCase());
  const statusText = (r) => ({ human_accepted: "인간 승인 근거", accepted: "인간 승인 근거", validated: "검증 근거", verified: "검증 근거", provisional: state.graph?.corpus_preview ? "잠정 · 별도 모델 평가" : "잠정 역사 기록", historical: "잠정 역사 기록" }[r.status] || r.status || "상태 미확인");
  const short = (s, n = 25) => [...clean(s)].length > n ? [...clean(s)].slice(0, n - 1).join("") + "…" : clean(s);
  const readable = (v) => v == null || v === "" ? "미확인" : typeof v === "object" ? JSON.stringify(v, null, 2) : String(v);
  const collection = (name) => records(state.graph?.[name]);
  const nodeMaterial = (n) => clean(n.material_system || n.material_family || n.data?.material_system || "미분류");
  const specimenIds = (n) => [...ids(n.specimen_ids), ...ids(n.specimen_id)].filter(Boolean);
  const lookup = (map, keys) => [...new Set(ids(keys))].map((k) => typeof k === "object" ? k : map.get(k)).filter(Boolean);
  const announce = (s) => { $("announcement").textContent = s; };
  function element(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v))); if (parent) parent.appendChild(e); return e; }
  function textSVG(value, attrs, parent) { const e = element("text", attrs, parent); e.textContent = value; return e; }
  function setOptions(select, entries, first, value) {
    select.replaceChildren(new Option(first, ""));
    entries.forEach(([id, label]) => select.add(new Option(label, id)));
    select.value = entries.some(([id]) => id === value) ? value : "";
  }
  function availableSpecimens(material) {
    const used = new Set(collection("nodes").filter((n) => compositionAllows(n) && (!material || nodeMaterial(n) === material)).flatMap(specimenIds));
    return [...used].map((id) => [id, state.specimens.get(id)?.label || state.specimens.get(id)?.name || state.specimens.get(id)?.composition || id]).sort((a, b) => clean(a[1]).localeCompare(clean(b[1]), "en", { numeric: true }));
  }
  function updateOptions(chooseDefault = false) {
    const materials = [...new Set(collection("nodes").filter(compositionAllows).map(nodeMaterial))].sort();
    let material = $("materialFilter").value;
    if (chooseDefault) material = state.graph.default_view?.material_system || materials.find((v) => /Ti.*Nb.*Mo.*Ta.*W/i.test(v)) || materials[0] || "";
    setOptions($("materialFilter"), materials.map((v) => [v, v]), "모든 재료계", material);
    const spec = availableSpecimens(material);
    let specimen = $("specimenFilter").value;
    if (chooseDefault) specimen = state.graph.default_view?.specimen_id || spec.find(([, label]) => /Ti\s*0[._·]?5|Ti₀[.₅]?₅/i.test(clean(label)))?.[0] || "";
    setOptions($("specimenFilter"), spec, "모든 시편", specimen);
    const propertyNodes = collection("nodes").filter((n) => compositionAllows(n) && ["Property", "Performance"].includes(n.type) && (!material || nodeMaterial(n) === material) && (!specimen || specimenIds(n).includes(specimen)));
    setOptions($("propertyFilter"), propertyNodes.map((n) => [n.id, short(n.label, 58)]).sort((a, b) => a[1].localeCompare(b[1])), state.mode === "expert" ? "목표 물성 / 성능 선택" : "모든 물성 / 성능", $("propertyFilter").value);
  }
  function metric(name, fallback) { const value = state.graph?.stats?.[name]; return typeof value === "number" ? value : fallback; }
  function setSummary() {
    const nodes = collection("nodes"), edges = collection("edges");
    $("totalNodes").textContent = nodes.length.toLocaleString();
    $("instanceCount").textContent = (records(state.graph.normalization?.instances).length || nodes.length).toLocaleString();
    $("conceptCount").textContent = records(state.graph.normalization?.concepts).filter(c => (c.instance_ids || []).length && c.type !== "Relation").length.toLocaleString();
    $("conceptCount").title = "실험 인스턴스를 갖는 노드 개념 수입니다. 상위 개념과 관계 개념은 개념 묶음에서 별도로 확인합니다.";
    $("totalEdges").textContent = edges.length.toLocaleString();
    $("acceptedCount").textContent = metric("accepted_observations", metric("human_accepted_observations", nodes.filter((n) => n.type === "Property" && ["human_accepted", "accepted"].includes(n.status)).length)).toLocaleString();
    $("acceptedCount").parentElement.title = `승인 과학 레코드 ${metric("accepted_scientific_records", 0)}개 중 관측 수입니다. 독립 실험 수가 아닙니다.`;
    $("provisionalCount").textContent = edges.filter(isProvisional).length.toLocaleString();
    $("validatedFilterCount").textContent = edges.filter((e) => !isProvisional(e)).length;
    $("provisionalFilterCount").textContent = edges.filter(isProvisional).length;
    const revision = state.graph.pipeline_revision || state.graph.provenance?.pipeline_revision || "Graph v0.1";
    const created = state.graph.created_at || state.graph.creation_timestamp;
    let stamp = created ? new Date(created).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "";
    $("snapshotLabel").textContent = `${revision}${stamp ? " · " + stamp : ""}`;
    const legacy = state.graph.legacy_catalog;
    if (legacy) {
      const concepts = records(legacy.concepts), families = records(legacy.relation_families);
      $("legacyCatalog").hidden = false;
      $("legacyCount").textContent = `${concepts.length} / ${families.length}`;
      $("legacyContent").innerHTML = `<strong>보존된 개념 ${concepts.length}</strong><ul>${concepts.map((c) => `<li>${escaped(c.preferred_label || c.label || c.concept_id || c.id)}</li>`).join("")}</ul><strong>잠정 관계 계열 ${families.length}</strong><ul>${families.map((r) => `<li>${escaped(r.relation_type || r.label || r.id)}<small>${escaped(r.source_label || "")} · ${escaped(r.target_label || "")}</small></li>`).join("")}</ul><p>역사적 인과 표현도 인과 검증을 의미하지 않습니다. 원본 계보는 내보낸 스냅샷에 포함됩니다.</p>`;
    }
  }
  function trace(startIds, edges, direction = "both") {
    const neighbors = new Map();
    for (const e of edges) {
      if (direction !== "backward") { if (!neighbors.has(e.source)) neighbors.set(e.source, []); neighbors.get(e.source).push(e.target); }
      if (direction !== "forward") { if (!neighbors.has(e.target)) neighbors.set(e.target, []); neighbors.get(e.target).push(e.source); }
    }
    const found = new Set(startIds), queue = [...startIds];
    for (let i = 0; i < queue.length; i++) for (const n of neighbors.get(queue[i]) || []) if (!found.has(n)) { found.add(n); queue.push(n); }
    return found;
  }
  function groupedView() { return state.view === "concepts" && !!state.graph?.corpus_preview; }
  function projectedId(node) {
    const identity = node.display_concept_id || node.canonical_concept_id;
    const scope = ($("corpusSource").value || !identity) ? node.source_ids : [];
    return JSON.stringify([scope, node.type, identity || node.id]);
  }
  function projectConcepts(nodes, edges) {
    const groups = new Map(), membership = new Map();
    for (const n of nodes) {
      const id = projectedId(n);
      membership.set(n.id, id);
      if (!groups.has(id)) groups.set(id, {id, type:n.type, label:n.canonical_name || n.label, members:[],
        papers:new Set(), claims:new Set(), locations:new Set(), reviews:new Set(), incident:[]});
      const group = groups.get(id);
      if (state.demo?.labels?.[n.canonical_name]) group.label = state.demo.labels[n.canonical_name];
      group.members.push(n);
      n.source_ids.forEach(k => group.papers.add(k));
      addSupport(group, n);
    }
    function addSupport(group, row) {
      (row.claim_ids || []).forEach(k => group.claims.add(k));
      (row.evidence_ids || []).forEach(k => group.locations.add(state.graph.evidence_locations?.[k] || k));
      group.reviews.add(row.review_display?.status || row.status || "unknown");
    }
    const links = edges.map(e => {
      const link = {...e, source:membership.get(e.source), target:membership.get(e.target)};
      for (const id of new Set([link.source, link.target])) {
        const g = groups.get(id);
        g.incident.push(e);
        addSupport(g, e);
        if (e.id.startsWith("revision:")) g.claims.add(e.id);
      }
      return link;
    });
    const names = new Map();
    for (const g of groups.values()) {
      const key = JSON.stringify([g.type,g.label]);
      if (!names.has(key)) names.set(key, []);
      names.get(key).push(g);
      g.status = g.reviews.size > 1 ? "mixed" : [...g.reviews][0];
    }
    for (const matches of names.values()) if (matches.length > 1) {
      for (const g of matches) {
        const n = g.members[0];
        g.qualifier = n.display_qualifier || [n.specimen_id || n.source_ids.join(", "), n.label === g.label ? "" : n.label].filter(Boolean).join(" · ");
        if (matches.some(other => other !== g && other.members[0].label === n.label && other.members[0].specimen_id === n.specimen_id))
          g.qualifier += " · " + (n.canonical_concept_id || n.id).split(":").at(-1);
      }
    }
    return {groups, links, membership};
  }
  function showConceptGroup(id) {
    const g = state.projection?.groups.get(id);
    if (!g) return;
    state.selected = {kind:"group", id};
    $("clearSelection").hidden = false;
    const name = nodeId => {const n=state.nodes.get(nodeId); return n.canonical_name || n.label;};
    const demo = state.demo;
    const edges = g.incident.map(e => {
      const note = demo?.relations[e.id];
      return `<button class="instance-row" data-group-edge="${escaped(e.id)}"><strong>${escaped(note?.label || (name(e.source)+" → "+name(e.target)))}</strong><small>${escaped(note?.kind || e.relation)} · ${escaped(note?.locator || e.review_display?.status || e.status)}${g.papers.size > 1 ? " · " + escaped(e.source_ids.join(", ")) : ""}</small></button>`;
    }).join("");
    const members = g.members.map(n => `<button class="instance-row" data-group-member="${escaped(n.id)}"><span>${escaped(n.label)}</span><small>${escaped(n.id)}</small></button>`).join("");
    const panel = $("inspectorContent");
    panel.innerHTML = `<span class="detail-type">${escaped(g.type)} · ${demo ? "SOURCE-CHECKED SELECTION" : "CONCEPT"}</span><h2 class="detail-heading">${escaped(g.label)}</h2>
      <p>${g.papers.size} paper${g.papers.size === 1 ? "" : "s"} · ${g.claims.size} identified claims · ${g.locations.size} source locations</p>
      <section class="detail-section"><h3>Connected relations · ${g.incident.length}</h3>${edges || "No recorded relation"}</section>
      <details><summary>Individual records · ${g.members.length}</summary>${members}</details>
      <p class="small-note">Record review status · ${escaped([...g.reviews].join(" / "))}</p>`;
    panel.querySelectorAll("[data-group-edge]").forEach(b => b.onclick = () => select("edge", b.dataset.groupEdge));
    panel.querySelectorAll("[data-group-member]").forEach(b => b.onclick = () => select("node", b.dataset.groupMember));
    highlight();
  }
  function applyFilters() {
    if (!state.graph) return;
    const material = $("materialFilter").value, specimen = $("specimenFilter").value, property = $("propertyFilter").value, query = $("searchInput").value.trim().toLowerCase();
    const showValid = $("validatedFilter").checked, showProv = $("provisionalFilter").checked;
    let nodes = collection("nodes").filter((n) => compositionAllows(n) && (!material || nodeMaterial(n) === material) && (!specimen || specimenIds(n).includes(specimen)) && (isProvisional(n) ? showProv : showValid));
    let nodeIds = new Set(nodes.map((n) => n.id));
    const review = $("reviewOriginFilter").value;
    let edges = collection("edges").filter((e) => (!review || e.review_display?.status === review || (state.graph.corpus_preview && review === "provisional" && e.status === review)) && (!$("hideRejected").checked || e.human_review?.status !== "rejected") && compositionAllows(e) && nodeIds.has(e.source) && nodeIds.has(e.target) && (isProvisional(e) ? showProv : showValid));
    const forward = state.graph.corpus_preview ? state.corpusForward : "";
    if (property || forward) {
      const start = forward || property;
      const path = nodeIds.has(start) ? trace([start], edges, forward ? "forward" : state.mode === "expert" ? "backward" : "both") : new Set();
      nodes = nodes.filter((n) => path.has(n.id));
    }
    if (query) {
      const matched = new Set(nodes.filter((n) => [n.label, n.type, nodeMaterial(n), clean(n.data)].join(" ").toLowerCase().includes(query)).map((n) => n.id));
      // Search retains immediate documented neighbors, never creates a connection.
      const nearby = new Set(matched);
      for (const e of edges) if (matched.has(e.source) || matched.has(e.target)) { nearby.add(e.source); nearby.add(e.target); }
      nodes = nodes.filter((n) => nearby.has(n.id));
    }
    nodeIds = new Set(nodes.map((n) => n.id)); edges = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));
    state.projection = groupedView() ? projectConcepts(nodes, edges) : null;
    state.filtered = state.projection ? [...state.projection.groups.values()] : nodes;
    state.filteredEdges = state.projection?.links || edges;
    const title = forward || property ? state.nodes.get(forward || property)?.label : specimen ? state.specimens.get(specimen)?.label || state.specimens.get(specimen)?.name || specimen : material || "모든 재료계";
    $("viewTitle").textContent = short(title || "기록된 PSPP 연결", 75);
    if (state.demo) $("viewTitle").textContent = state.demo.title;
    else if (state.graph.corpus_preview && !material && !specimen && !property && $("corpusSource").value)
      $("viewTitle").textContent = state.sources.get($("corpusSource").value)?.title || $("corpusSource").value;
    $("viewTitle").title = $("viewTitle").textContent;
    $("viewModeLabel").textContent = forward ? "FORWARD EVIDENCE EXPLORER" : state.mode === "expert" ? "BACKWARD EVIDENCE EXPLORER" : "MATERIAL EXPLORER";
    $("viewCount").textContent = `${nodes.length} 노드 · ${edges.length} 관계`;
    if (groupedView()) {
      $("conceptNavCount").textContent = state.filtered.length;
      $("viewCount").textContent = `${state.filtered.length} concepts · ${edges.length} relations`;
      $("viewModeLabel").textContent = state.demo ? "SOURCE-CHECKED SELECTION · PAPER " + state.demoPaper : "CONCEPT VIEW";
    }
    if ($("checkedExampleLink")) {
      const pid = state.sources.get($("corpusSource").value)?.paper_id;
      const available = !!state.graph.checked_examples?.[pid] && !state.demoRequested;
      $("checkedExampleLink").hidden = !available;
      if (available) $("checkedExampleLink").href = "?demo=" + encodeURIComponent(pid);
    }
    const needsScope = state.graph.corpus_preview && !$("corpusSource").value && nodes.length > 240;
    if ($("corpusCoverage")) {
      $("emptyState").querySelector("strong").textContent = needsScope ? "논문이나 재료계를 선택하세요" : "이 조건에 해당하는 기록이 없습니다";
      $("emptyState").querySelector("p").textContent = needsScope ? "선택 범위에 표시할 기록이 많습니다. 왼쪽 필터로 그래프를 좁힐 수 있습니다." : "원소 선택이나 논문·재료계 필터를 바꿔 보세요.";
      $("emptyReset").hidden = Boolean(needsScope);
    }
    $("emptyState").hidden = nodes.length > 0 && !needsScope;
    $("partialNotice").textContent = state.mode === "expert" ? "역방향 탐색은 문헌 경로의 조회이며 공정 추천이 아닙니다." : "PSPP 경로의 빈 단계는 추론으로 채우지 않습니다.";
    if (needsScope) {
      $("world").replaceChildren(); state.positions.clear();
    } else renderGraph();
    if (state.selected) { const exists = state.selected.kind === "group" ? state.projection?.groups.has(state.selected.id) : state.selected.kind === "node" ? nodeIds.has(state.selected.id) : edges.some((e) => e.id === state.selected.id); if (!exists) clearSelection(); else if (state.selected.kind === "group") showConceptGroup(state.selected.id); else highlight(); }
    announce(`${nodes.length}개 노드와 ${edges.length}개 관계가 표시됩니다.`);
  }
  function wrapLabel(label, max = 23, lines = 2) {
    let remaining = clean(label).trim(); const out = [];
    for (let i = 0; i < lines && remaining; i++) {
      if ([...remaining].length <= max) { out.push(remaining); break; }
      const head = [...remaining].slice(0, max).join("");
      let cut = head.lastIndexOf(" "); if (cut < max * .45) cut = head.length;
      if (i === lines - 1) { out.push([...remaining].slice(0, max - 1).join("") + "…"); break; }
      out.push(remaining.slice(0, cut)); remaining = remaining.slice(cut).trim();
    }
    return out.length ? out : ["이름 미확인"];
  }
  function renderGraph() {
    const world = $("world"); world.replaceChildren(); state.positions.clear();
    const types = state.graph.corpus_preview && state.filtered.some(n => n.type === "Other") ? [...TYPES, "Other"] : TYPES;
    const visibleTypes = state.demo ? types.filter(t => state.filtered.some(n => n.type === t)) : types;
    const lanes = visibleTypes.map((type) => ({ type, nodes: state.filtered.filter((n) => n.type === type) }));
    // Stabilize ordering by specimen, then accepted evidence first, then label.
    for (const lane of lanes) lane.nodes.sort((a, b) => clean(a.specimen_id).localeCompare(clean(b.specimen_id), "en", { numeric: true }) || (lane.type === "Processing" ? (a.process_order ?? Number.MAX_SAFE_INTEGER) - (b.process_order ?? Number.MAX_SAFE_INTEGER) : 0) || Number(isProvisional(a)) - Number(isProvisional(b)) || clean(a.label).localeCompare(clean(b.label), "en", { numeric: true }));
    const laneW = groupedView() ? 250 : 232, gap = state.demo ? 62 : 44, cardW = laneW - 28;
    const nodeLines = n => groupedView() ? wrapLabel(n.label, state.demo ? 18 : 23, 6) : wrapLabel(n.label, 20, 2);
    const longest = Math.max(2, ...state.filtered.map(n => nodeLines(n).length + (n.qualifier ? 1 : 0)));
    const cardH = groupedView() ? 47 + longest * 19 : 77, rowGap = 29, top = 125;
    const maxCount = Math.max(1, ...lanes.map((l) => l.nodes.length));
    const height = Math.max(state.demo ? 330 : 440, top + maxCount * (cardH + rowGap) + 22), width = lanes.length * (laneW + gap) - gap;
    state.bounds = { width, height };
    const laneLayer = element("g", { class: "lanes" }, world);
    lanes.forEach((lane, i) => {
      const x = i * (laneW + gap);
      element("rect", { x, y: 0, width: laneW, height, rx: 12, class: "lane-bg" }, laneLayer);
      element("rect", { x: x + 16, y: 23, width: 6, height: 6, rx: 2, fill: COLORS[lane.type] }, laneLayer);
      textSVG(lane.type.toUpperCase(), { x: x + 30, y: 30, class: "lane-label" }, laneLayer);
      textSVG(state.demo ? `${lane.nodes.length} concept${lane.nodes.length===1?"":"s"}` : `${TYPE_KO[lane.type]} · ${lane.nodes.length}`, { x: x + 16, y: 54, class: "lane-subtitle" }, laneLayer);
      if (!lane.nodes.length) {
        textSVG("근거 미포함", { x: x + laneW / 2, y: 185, "text-anchor": "middle", class: "lane-empty" }, laneLayer);
        textSVG("부분 경로를 그대로 표시", { x: x + laneW / 2, y: 207, "text-anchor": "middle", class: "lane-empty" }, laneLayer);
      }
      lane.nodes.forEach((node, j) => state.positions.set(node.id, { x: x + 14, y: top + j * (cardH + rowGap) + (state.demo && maxCount === 1 ? (i % 2) * 65 : 0), width: cardW, height: cardH, lane: i }));
    });
    const edgeLayer = element("g", { class: "edges" }, world);
    const ports = new Map();
    function portKey(id, right) { return JSON.stringify([id,right]); }
    function portY(id, right, end) {
      const list = ports.get(portKey(id,right)), p = state.positions.get(id);
      return p.y + p.height * (list.indexOf(end)+1) / (list.length+1);
    }
    for (const e of state.filteredEdges) {
      const a=state.positions.get(e.source), b=state.positions.get(e.target);
      if (!a || !b) continue;
      for (const [id,right,end] of [[e.source,a.lane<=b.lane,e.id+"-out"],[e.target,a.lane>=b.lane,e.id+"-in"]]) {
        const key=portKey(id,right);
        if (!ports.has(key)) ports.set(key,[]);
        ports.get(key).push(end);
      }
    }
    let skipLaneRoute = 0;
    for (const edge of state.filteredEdges) {
      const a = state.positions.get(edge.source), b = state.positions.get(edge.target); if (!a || !b) continue;
      const forward = a.lane < b.lane; const same = a.lane === b.lane;
      let ax = a.x + (forward || same ? a.width : 0), bx = b.x + (forward ? 0 : b.width), ay = portY(edge.source, forward || same, edge.id+"-out"), by = portY(edge.target, !forward, edge.id+"-in");
      let d, labelX = (ax + bx) / 2, labelY = (ay + by) / 2 - 7;
      if (Math.abs(a.lane - b.lane) > 1) {
        // Skip-lane references travel through the empty header strip, never through a State card.
        const routeY = 76 + (skipLaneRoute++ % 5) * 8;
        const exitX = ax + (forward ? 22 : -22), enterX = bx + (forward ? -22 : 22);
        d = `M ${ax} ${ay} L ${exitX} ${ay} L ${exitX} ${routeY} L ${enterX} ${routeY} L ${enterX} ${by} L ${bx} ${by}`;
        labelX = (exitX + enterX) / 2; labelY = routeY - 6;
      }
      else if (same) { const offset = 28 + Math.min(Math.abs(ay - by) / 6, 14); d = `M ${ax} ${ay} C ${ax + offset} ${ay}, ${bx + offset} ${by}, ${bx} ${by}`; }
      else { const bend = Math.max(40, Math.abs(bx - ax) * .48); d = `M ${ax} ${ay} C ${ax + (forward ? bend : -bend)} ${ay}, ${bx - (forward ? bend : -bend)} ${by}, ${bx} ${by}`; }
      const group = element("g", { class: `edge llm-${edge.review_display?.status || "provisional"} review-${edge.human_review?.status || "pending"}${isProvisional(edge) ? " provisional" : ""}${edgeAudit(edge).unresolved ? " unresolved" : ""}`, "data-id": edge.id, tabindex: "0", role: "button", "aria-label": `${(state.projection?.groups.get(edge.source) || state.nodes.get(edge.source))?.label} → ${(state.projection?.groups.get(edge.target) || state.nodes.get(edge.target))?.label}, ${edge.label || edge.relation}, ${statusText(edge)}` }, edgeLayer);
      element("path", { d, class: "edge-path", "marker-end": `url(#${isProvisional(edge) ? "arrowProvisional" : "arrowValidated"})` }, group);
      element("path", { d, class: "edge-hit" }, group);
      const title = element("title", {}, group); title.textContent = `${edge.label || edge.relation}\n${statusText(edge)} · 인과성은 별도 검증 대상`;
      if (edgeAudit(edge).unresolved) textSVG("!", { x: labelX, y: labelY + 15, class: "edge-unresolved-mark", "aria-label": "미해결 조건 있음" }, group);
      if (state.filteredEdges.length <= 60) textSVG(short(edgeAudit(edge).scientific_relation_label || edge.label || edge.relation, 32), { x: labelX, y: labelY, class: "edge-label", "text-anchor": "middle" }, group);
      group.addEventListener("click", (e) => { if (state.drag?.moved) return; e.stopPropagation(); select("edge", edge.id); });
      group.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select("edge", edge.id); } });
    }
    const nodeLayer = element("g", { class: "nodes" }, world);
    for (const node of state.filtered) {
      const p = state.positions.get(node.id); if (!p) continue;
      const group = element("g", { class: `node${isProvisional(node) ? " provisional" : ""}`, transform: `translate(${p.x},${p.y})`, "data-id": node.id, tabindex: "0", role: "button", "aria-label": `${node.type}: ${node.label}, ${statusText(node)}` }, nodeLayer);
      element("rect", { width: cardW, height: cardH, rx: 7, class: "node-box" }, group);
      element("rect", { x: 0, y: 17, width: 3, height: 41, rx: 1, class: "node-type-bar", fill: COLORS[node.type] || COLORS.State }, group);
      const lines = nodeLines(node);
      lines.forEach((line, i) => textSVG(line, { x: 13, y: 24 + i * 19, class: "node-title" }, group));
      if (node.qualifier) textSVG(short(node.qualifier, 28), {x:13,y:24+lines.length*18,class:"node-meta"}, group);
      element("circle", { cx: 16, cy: cardH-15, r: 2.5, class: "node-status" }, group);
      const meta = isProvisional(node) ? "PROVISIONAL" : node.status === "validated" ? "VALIDATED" : "HUMAN ACCEPTED";
      textSVG(groupedView() ? `${node.members.length} record${node.members.length===1?"":"s"} · ${node.locations.size} location${node.locations.size===1?"":"s"}` : `${meta} · ${node.evidence_count} evidence`, { x: 24, y: cardH-12, class: "node-meta" }, group);
      const title = element("title", {}, group); title.textContent = `${node.label}\n${statusText(node)}\n개념: ${node.canonical_name || node.canonical_concept_id || "미정규화"}`;
      if (/ambiguous|unresolved|review/i.test(node.normalization_status || "")) textSVG("!", { x: p.width - 15, y: 64, class: "unresolved-mark", "aria-label": "정규화 검토 필요" }, group);
      group.addEventListener("click", (e) => { if (state.drag?.moved) return; e.stopPropagation(); groupedView() ? showConceptGroup(node.id) : select("node", node.id); });
      group.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); groupedView() ? showConceptGroup(node.id) : select("node", node.id); } });
    }
    requestAnimationFrame(fitGraph);
  }
  function transform() { $("world").setAttribute("transform", `translate(${state.tx},${state.ty}) scale(${state.scale})`); $("zoomLabel").textContent = `${Math.round(state.scale * 100)}%`; }
  function fitGraph() {
    const w = $("graphCanvas").clientWidth, h = $("graphCanvas").clientHeight;
    if (!w || !h) return;
    state.scale = Math.min(1.15, (w - 50) / state.bounds.width, (h - 115) / state.bounds.height);
    state.scale = Math.max(.035, state.scale);
    state.tx = (w - state.bounds.width * state.scale) / 2; state.ty = 53 + (h - 115 - state.bounds.height * state.scale) / 2; transform();
  }
  function zoom(factor, x, y) {
    const canvas = $("graphCanvas"); x ??= canvas.clientWidth / 2; y ??= canvas.clientHeight / 2;
    const old = state.scale, next = Math.max(.035, Math.min(3, old * factor)); state.tx = x - (x - state.tx) * next / old; state.ty = y - (y - state.ty) * next / old; state.scale = next; transform();
  }
  function highlight() {
    const selected = state.selected; const nearNodes = new Set(ids(state.path?.node_ids)), nearEdges = new Set(ids(state.path?.edge_ids));
    if (state.projection && selected) {
      const key = selected.kind === "node" ? state.projection.membership.get(selected.id) : selected.id;
      if (selected.kind !== "edge") nearNodes.add(key);
      for (const e of state.filteredEdges) {
        if (selected.kind === "edge" ? e.id === key : e.source === key || e.target === key) {
          nearNodes.add(e.source); nearNodes.add(e.target); nearEdges.add(e.id);
        }
      }
    } else if (selected?.kind === "node") {
      nearNodes.add(selected.id);
      if (["Property", "Performance"].includes(state.nodes.get(selected.id)?.type)) {
        for (const id of trace([selected.id], state.filteredEdges, "backward")) nearNodes.add(id);
        for (const edge of state.filteredEdges) if (nearNodes.has(edge.source) && nearNodes.has(edge.target)) nearEdges.add(edge.id);
      } else for (const edge of state.filteredEdges) if (edge.source === selected.id || edge.target === selected.id) { nearNodes.add(edge.source); nearNodes.add(edge.target); nearEdges.add(edge.id); }
    }
    if (selected?.kind === "edge") { const edge = state.edges.get(selected.id); if (edge) { nearEdges.add(edge.id); nearNodes.add(edge.source); nearNodes.add(edge.target); } }
    document.querySelectorAll(".node").forEach((el) => { const id = el.dataset.id; el.classList.toggle("selected", ["group","node"].includes(selected?.kind) && selected.id === id); el.classList.toggle("neighbor", !!(selected || state.path) && nearNodes.has(id)); el.classList.toggle("dim", !!(selected || state.path) && !nearNodes.has(id)); });
    document.querySelectorAll(".edge").forEach((el) => { const id = el.dataset.id; el.classList.toggle("selected", !!(selected || state.path) && nearEdges.has(id)); el.classList.toggle("focused", selected?.kind === "edge" && selected.id === id); el.classList.toggle("path-highlight", ids(state.path?.edge_ids).includes(id)); el.classList.toggle("dim", !!(selected || state.path) && !nearEdges.has(id)); });
  }
  const reviewLabels = {approved:"범위별 승인",held:"보류 / 미해결",correction_requested:"수정 요청",rejected:"기각",pending:"새 검토 대기"};
  function reviewBadge(record) {
    const h=record.human_review, last=h?.history?.at(-1);
    return last ? `<span class="badge review-${escaped(h.status)}">${escaped(reviewLabels[h.status])} · ${escaped(last.validation_category)}</span>` : "";
  }
  const llmLabels={gpt_confirmed:"GPT-confirmed with scope",gpt_hold:"GPT-hold",correction_proposed:"Correction proposed",unsupported:"Unsupported by source",provisional:"Provisional"};
  function llmBadge(record){return record.llm_review?.latest_event_id ? `<span class="badge llm-${escaped(record.llm_review.status)}">LLM · ${escaped(llmLabels[record.llm_review.status])}</span>` : "";}
  function badge(record) { return llmBadge(record) + reviewBadge(record) + `<span class="badge${isProvisional(record) ? " provisional" : ""}">${escaped(statusText(record))}</span>`; }
  function dataList(data, omit = []) {
    if (!data || typeof data !== "object") return `<p>${escaped(readable(data))}</p>`;
    const entries = Object.entries(data).filter(([k]) => !omit.includes(k));
    if (!entries.length) return '<p class="small-note">기록된 상세값이 없습니다.</p>';
    return `<dl class="data-list">${entries.map(([key, value]) => `<dt>${escaped(key.replaceAll("_", " "))}</dt><dd>${escaped(readable(value))}</dd>`).join("")}</dl>`;
  }
  function rawDetails(record, label = "원본 연결 기록 보기") { return `<details><summary>${escaped(label)}</summary><pre>${escaped(JSON.stringify(record, null, 2))}</pre></details>`; }
  function datumText(value) {
    if (value == null) return "미기록";
    if (typeof value !== "object") return String(value);
    if (Array.isArray(value)) return value.map(datumText).join(" · ");
    if (value.value != null) return typeof value.value === "object" ? JSON.stringify(value.value) : String(value.value);
    if (value.raw != null) return String(value.raw);
    if (value.reason) return `${value.status || "미확인"}: ${value.reason}`;
    if (value.name && value.datum) return `${value.name}: ${datumText(value.datum)}${value.unit?.value && value.unit.value !== "label" ? " " + value.unit.value : ""}`;
    return JSON.stringify(value);
  }
  function conciseData(record) {
    const d = record.data || {}, result = {};
    const keys = ["value", "unit", "method", "raw_operation", "operation_type", "environment", "parameters", "raw_formula", "basis", "phase", "state"];
    for (const k of keys) if (d[k] != null && (!Array.isArray(d[k]) || d[k].length)) result[k] = datumText(d[k]);
    if (!Object.keys(result).length) return '<p class="small-note">정확한 전체 필드는 하단 원본 JSON에서 확인할 수 있습니다.</p>';
    return dataList(result);
  }
  function conditionsHTML(record) {
    const d = record.data?.data || record.data || record;
    const conditions = d.test_conditions || d.conditions || [];
    const out = {};
    for (const c of conditions) out[c.name || c.id || "condition"] = datumText(c.datum || c.value || c) + (c.unit?.value && c.unit.value !== "label" ? " " + c.unit.value : "");
    for (const key of ["method", "test_mode", "geometry_mm", "material_state", "uncertainty", "repeat_count", "identity_scope", "comparison_limit"]) if (d[key] != null) out[key] = datumText(d[key]);
    return dataList(out) + rawDetails(record, "조건 원본 기록");
  }
  function mergedConditionsHTML(conditionRecords) {
    const values = new Map();
    const add = (key, value) => { if (!values.has(key)) values.set(key, []); if (!values.get(key).includes(value)) values.get(key).push(value); };
    for (const record of conditionRecords) {
      const d = record.data?.data || record.data || record;
      for (const c of d.test_conditions || d.conditions || []) add(c.name || c.id || "condition", datumText(c.datum || c.value || c) + (c.unit?.value && c.unit.value !== "label" ? " " + c.unit.value : ""));
      for (const key of ["geometry_mm", "material_state", "uncertainty", "repeat_count"]) if (d[key] != null) add(key, d[key]?.status === "not_reported" ? "not reported" : datumText(d[key]));
    }
    return dataList(Object.fromEntries([...values].map(([key, value]) => [key, value.join(" / ")]))) + `<details><summary>전체 조건·측정 맥락 ${conditionRecords.length}개</summary><pre>${escaped(JSON.stringify(conditionRecords, null, 2))}</pre></details>`;
  }
  function quoteOf(e) {
    for (const key of ["quote", "exact_quote", "source_quote", "evidence_text", "excerpt", "text", "raw_text", "source_text", "verbatim", "sentence"]) if (typeof e[key] === "string" && e[key]) return e[key];
    for (const key of ["evidence", "raw", "source_evidence", "locator", "data"]) if (e[key] && typeof e[key] === "object") { const found = quoteOf(e[key]); if (found) return found; }
    return null;
  }
  function sourceHTML(source) {
    const doi = clean(source.doi || source.source_doi).replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
    const link = source.url || source.source_url || source.publisher_url;
    const safeLink = typeof link === "string" && /^https?:\/\//i.test(link) ? link : null;
    return `<div class="source-card"><strong>${escaped(source.title || source.name || source.original_filename || source.filename || source.label || source.id)}</strong><div class="source-links">${doi ? `<a href="https://doi.org/${encodeURI(doi)}" target="_blank" rel="noopener noreferrer">DOI · 논문 열기 ↗</a>` : ""}${safeLink ? `<a href="${escaped(safeLink)}" target="_blank" rel="noopener noreferrer">출처 열기 ↗</a>` : ""}</div><div class="source-id">${escaped(source.id)}${doi ? "<br>" + escaped(doi) : "<br>DOI 미검증 / 미기록"}</div>${rawDetails(source, "출처·해시·계보")}</div>`;
  }
  function evidenceHTML(evidence) {
    const quote = quoteOf(evidence);
    const locator = evidence.locator || evidence.location || evidence.source_pointer || evidence.record_pointer || evidence.provenance;
    return `<div class="evidence-card"><div class="evidence-source">${escaped(evidence.label || evidence.id)}${evidence.status ? " · " + escaped(statusText(evidence)) : ""}</div>${quote ? `<blockquote>${escaped(quote)}</blockquote>` : '<p>문장 인용은 이 기록에 포함되지 않았습니다. 아래 원본 구조화 기록을 확인하세요.</p>'}${locator ? `<p class="note">${escaped(typeof locator === "string" ? locator : JSON.stringify(locator))}</p>` : ""}${rawDetails(evidence, "원본 근거 전체 보기")}</div>`;
  }
  async function renderCorpusEvidence(kind, record) {
    const source = state.sources.get(record.source_ids[0]);
    const panel = $("inspectorContent");
    const id = record.id;
    if (state.demo) panel.closest(".inspector").scrollTop=0;
    panel.innerHTML = `<span class="detail-type">${escaped(kind === "edge" ? record.relation : record.type)}</span><h2 class="detail-heading">${escaped(record.label || record.relation)}</h2><p>원문 근거를 확인하는 중입니다.</p>`;
    try {
      const response = await fetch(`./data/papers/${encodeURIComponent(source.paper_id)}.json`);
      if (!response.ok) throw Error(`Source evidence unavailable (${response.status})`);
      const paper = await response.json();
      const proof = paper.records[id];
      if (paper.checkpoint !== state.graph.corpus_preview.checkpoint_sha256 || paper.source !== source.id || !proof) {
        throw Error("Corpus and source record identity mismatch");
      }
      const detail = {record:{...record, ...proof.record}, evidence:proof.evidence_ids.map(key => paper.locations[key]),
                      conditions:proof.condition_ids.map(key => paper.conditions[key])};
      if (state.selected?.kind !== kind || state.selected.id !== id) return;
      const original = detail.record;
      const checked = state.graph.checked_examples?.[source.paper_id]?.relations[id];
      const pageLink = () => "https://doi.org/" + encodeURI(source.doi);
      const checkedCard = checked ? `<section class="checked-result"><span class="eyebrow">${escaped(checked.kind)}</span><h2>${escaped(checked.label)}</h2><p>${escaped(checked.detail)}</p><a href="${escaped(pageLink(checked.page))}">Publisher · PDF p. ${checked.page} · ${escaped(checked.locator)} ↗</a></section>` : "";
      const history = record.review_display?.status || detail.review_status || record.status;
      const observations = original.data?.numerical_observations || [];
      const evidence = detail.evidence.map(e => {
        const page = e.page_number || e.page;
        return `<div class="evidence-card"><strong>PDF page ${escaped(page)}</strong><p>${escaped(e.locator)} · ${escaped(Object.values(e.bbox || {}).length ? [e.bbox.xMin,e.bbox.yMin,e.bbox.xMax,e.bbox.yMax].map(v=>Number(v).toFixed(1)).join(", ") : "")}</p></div>`;
      }).join("");
      const conditions = detail.conditions.map(c => c.kind ? dataList({[c.kind]: c.status}) : conditionsHTML(c)).join("");
      panel.innerHTML = `${checkedCard}<span class="detail-type">${escaped(kind === "edge" ? record.relation : record.type)}</span><h2 class="detail-heading">${escaped(original.label || original.predicate_raw || original.relation)}</h2>
        <p class="badge provisional">${escaped(history)} · ${escaped(original.human_acceptance === "not_reviewed" ? "human review pending" : original.human_acceptance || record.status)}</p>
        ${checked ? "<p>Source compared for this selection · Codex</p>" : ""}
        ${kind === "edge" ? `<section class="detail-section"><h3>기록된 관계 방향</h3><div class="relation-link"><button data-select-node="${escaped(record.source)}">${escaped(nodeName(record.source))}</button><span>→</span><button data-select-node="${escaped(record.target)}">${escaped(nodeName(record.target))}</button></div></section>` : conceptIdentityHTML(record)}
        ${!state.demo && kind === "node" && ["Property", "Performance"].includes(record.type) ? `<button data-backward="${escaped(id)}">역방향 탐색</button>` : ""}
        ${!state.demo && kind === "node" && record.type === "Processing" ? "<button id='corpusForward'>공정에서 순방향 탐색</button>" : ""}
        <section class="detail-section"><h3>출처 논문</h3>${sourceHTML(source)}</section>
        <section class="detail-section"><h3>보고된 조성 및 조건</h3>${conditions}${source.record_layer ? rawDetails(detail.nodes, "Endpoint values, specimen and stage") : ""}${observations.length ? rawDetails(observations, "원문 정량 관측과 단위") : ""}</section>
        <section class="detail-section"><h3>Source locations · ${detail.evidence.length}</h3>${evidence}</section>
        <section class="detail-section"><h3>검증 및 적용 범위</h3>${dataList({material_system:original.material_system, finding_origin:original.finding_origin, direction:original.direction, limitation:original.limitation})}${rawDetails(original, "Published record and review status")}</section>`;
      panel.querySelectorAll("[data-select-node]").forEach(b => b.onclick = () => select("node", b.dataset.selectNode));
      panel.querySelectorAll("[data-show-concept]").forEach(b => b.onclick = () => openConcept(b.dataset.showConcept));
      panel.querySelectorAll("[data-backward]").forEach(b => b.onclick = () => {
        setMode("expert"); $("propertyFilter").value = id; applyFilters(); select("node", id);
      });
      if ($("corpusForward")) $("corpusForward").onclick = () => {
        setMode("beginner"); $("propertyFilter").value = ""; state.corpusForward = id; applyFilters();
      };
    } catch (error) {
      if (state.selected?.kind === kind && state.selected.id === id) {
        panel.innerHTML = `<p role="alert">원문 근거 확인 실패 · ${escaped(error.message)}</p><button id="retryCorpusEvidence">다시 조회</button>`;
        $("retryCorpusEvidence").onclick = () => renderCorpusEvidence(kind, record);
      }
    }
  }
  function select(kind, id) {
    const record = kind === "node" ? state.nodes.get(id) : state.edges.get(id); if (!record) return;
    if (state.demoRequested && !compositionAllows(record)) return;
    state.selected = { kind, id }; $("clearSelection").hidden = false; highlight();
    if (state.graph.corpus_preview) {
      renderCorpusEvidence(kind, record);
      return;
    }
    const endpoints = kind === "edge" ? [state.nodes.get(record.source), state.nodes.get(record.target)].filter(Boolean) : [record];
    const evidenceRecords = lookup(state.evidence, record.evidence_ids);
    const sourceIds = [...ids(record.source_ids), ...evidenceRecords.flatMap((e) => [...ids(e.source_ids), ...ids(e.source_id)])];
    const sourceRecords = lookup(state.sources, sourceIds);
    const specimenRecords = lookup(state.specimens, endpoints.flatMap(specimenIds));
    const conditionRecords = lookup(state.conditions, [...ids(record.condition_ids), ...endpoints.flatMap((n) => ids(n.condition_ids))]);
    let html = `<span class="detail-type">${escaped(kind === "node" ? record.type.toUpperCase() : "DOCUMENTED RELATION")}</span><h2 class="detail-heading">${escaped(record.label || record.relation || id)}</h2><div class="badges">${badge(record)}${kind === "edge" ? '<span class="badge provisional">인과 검증과 별개</span>' : ""}</div>`;
    if (kind === "edge") html += edgeReviewHTML(record);
    if (kind === "node") html += conceptIdentityHTML(record);
    html += applicabilityHTML(record, endpoints);
    if (kind === "edge") html += `<section class="detail-section"><h3>연결된 기록</h3><div class="relation-link"><button data-select-node="${escaped(record.source)}">${escaped(state.nodes.get(record.source)?.label || record.source)}</button><span>→</span><button data-select-node="${escaped(record.target)}">${escaped(state.nodes.get(record.target)?.label || record.target)}</button></div><p>${escaped(record.relation)}</p><p class="small-note">방향은 원본의 관계 또는 맥락을 나타냅니다. 공정의 인과 효과나 재료 설계 권고로 해석하지 않습니다.</p></section>`;
    if (kind === "node") html += `<div class="selected-actions"><button data-focus-node="${escaped(id)}">연결 근거 강조</button>${["Property", "Performance"].includes(record.type) ? `<button data-backward="${escaped(id)}">역방향 탐색</button>` : ""}</div>`;
    if (isProvisional(record)) html += '<div class="notice">이 항목은 역사적 잠정 기록입니다. 구조적으로 표시 가능하다는 사실이 과학적 정확성이나 인간 승인을 의미하지 않습니다.</div>';
    if (record.data) html += `<section class="detail-section"><h3>${!state.demo && kind === "node" && record.type === "Processing" ? "공정 기록" : "기록된 값"}</h3>${conciseData(record)}</section>`;
    if (conditionRecords.length) html += `<section class="detail-section"><h3>처리 / 측정 조건</h3>${mergedConditionsHTML(conditionRecords)}</section>`;
    else html += '<section class="detail-section"><h3>처리 / 측정 조건</h3><p class="small-note">별도 조건 기록이 연결되지 않았습니다. 원본 근거의 상세 필드를 확인하세요.</p></section>';
    html += `<section class="detail-section"><h3>원문 / 원본 근거 <span class="muted">${evidenceRecords.length}</span></h3>${evidenceRecords.length ? evidenceRecords.map(evidenceHTML).join("") : '<p class="small-note">별도 근거 레코드가 없습니다. 아래 provenance를 확인하세요.</p>'}</section>`;
    html += `<section class="detail-section"><h3>출처 논문 <span class="muted">${sourceRecords.length}</span></h3>${sourceRecords.length ? sourceRecords.map(sourceHTML).join("") : '<p class="small-note">연결된 출처 레코드가 없습니다.</p>'}</section>`;
    if (specimenRecords.length) html += `<section class="detail-section"><h3>시편 / 조성</h3>${specimenRecords.map((s) => dataList({ "label": s.label || s.id, "material system": s.material_system, "status": statusText(s) }) + rawDetails(s, "시편 원본 기록")).join("<br>")}</section>`;
    html += `<section class="detail-section"><h3>검증과 계보</h3>${dataList({ "record id": record.id, "structural validity": record.structural_validity || record.validation?.structural_validity || "스냅샷 검증 결과 참조", "observation validity": record.observation_validity || record.validation?.observation_validity || "개별 기록 참조", "relation validity": record.relation_validity || record.validation?.relation_validity || "별도 인과 검증 없음", "human acceptance": record.human_acceptance || record.validation?.human_acceptance || (["human_accepted", "accepted"].includes(record.status) ? "인간 승인 근거에 연결" : "이 항목에 대한 승인 없음") })}${rawDetails(record, "노드 / 관계 원본 JSON")}</section>`;
    $("inspectorContent").innerHTML = html;
    $("inspectorContent").querySelectorAll("[data-show-concept]").forEach(b => b.addEventListener("click", () => openConcept(b.dataset.showConcept)));
    $("inspectorContent").querySelectorAll("[data-select-node]").forEach((b) => b.addEventListener("click", () => select("node", b.dataset.selectNode)));
    $("inspectorContent").querySelectorAll("[data-focus-node]").forEach((b) => b.addEventListener("click", () => focusNode(b.dataset.focusNode)));
    $("inspectorContent").querySelectorAll("[data-backward]").forEach((b) => b.addEventListener("click", () => { setMode("expert"); $("propertyFilter").value = b.dataset.backward; applyFilters(); select("node", b.dataset.backward); }));
    announce(`${record.label || record.relation} 선택됨. 근거 패널에서 상세 내용을 확인하세요.`);
  }
  function focusNode(id) {
    const p = state.positions.get(id); if (!p) return;
    state.scale = Math.max(state.scale, .8); state.tx = $("graphCanvas").clientWidth / 2 - (p.x + p.width / 2) * state.scale; state.ty = $("graphCanvas").clientHeight / 2 - (p.y + p.height / 2) * state.scale; transform();
  }
  function clearSelection() { state.selected = null; $("inspectorContent").innerHTML = emptyInspector; $("clearSelection").hidden = true; highlight(); }
  function setMode(mode) {
    state.corpusForward = "";
    if (state.view !== "instances" && !groupedView()) switchView("instances");
    state.mode = mode;
    for (const m of ["beginner", "expert"]) { $(`${m}Mode`).classList.toggle("active", m === mode); $(`${m}Mode`).setAttribute("aria-pressed", String(m === mode)); }
    $("modeHint").textContent = mode === "expert" ? "목표 물성 / 성능에서 시작해 기록된 선행 연결을 역방향으로 조회합니다." : "재료계를 선택해 문헌에 기록된 연결을 탐색합니다.";
    $("propertyLabel").textContent = mode === "expert" ? "원하는 물성 / 성능" : "물성 / 성능";
    updateOptions(); applyFilters();
  }
  function resetFilters() {
    clearPath(); switchView(state.graph.corpus_preview ? "concepts" : "instances");
    $("materialFilter").value = ""; $("specimenFilter").value = ""; $("propertyFilter").value = ""; $("searchInput").value = ""; $("validatedFilter").checked = true; $("provisionalFilter").checked = true;
    state.mode = "beginner"; updateOptions(!composition.selected.size); setMode("beginner"); clearSelection();
  }
  const CATEGORY = { structural: "구조적 연결", structural_relation: "구조적 연결", source_reported_association: "원문 보고 연관", experimental_comparison: "실험 비교", causal_claim: "인과 주장", unsupported_unresolved: "미지원 / 미해결", unsupported_or_unresolved: "미지원 / 미해결" };
  const RELATION = { documented_material_input: "입력 단계의 조성", reported_process_sequence: "문헌의 공정 순서", documented_at_output_stage: "출력 단계에 기록됨", characterization_support: "특성화 기록 연결", historical_reported_association: "원문 보고 연관" };
  const SCIENCE_STATUS = {
    human_accepted_structural_scope: "기존 인간 승인 · 구조 범위 한정", source_reported_association_unverified: "원문 보고 연관 · 미검증", documented_structural_unreviewed: "문헌 구조 연결 · 인간 검토 대기", unsupported_reference: "참조 근거 미지원",
    retain_existing_human_acceptance_scope: "기존 인간 승인 범위 유지", retain_provisional_and_review_measurement_conditions: "잠정 유지 · 측정 조건 재검토", retain_provisional_pending_human_review: "잠정 유지 · 인간 검토 대기", flag_unsupported_for_human_review_do_not_delete: "미지원 표시 후 인간 검토 · 원본 유지",
    documented_P_S_Property_association: "문헌에 기록된 P–S–Property 연관", human_accepted_structural_partial_path: "인간 승인 구조적 부분 경로", documented_structural_partial_path: "문헌 구조적 부분 경로", unsupported_applicability: "적용 범위 미지원", documented_with_unresolved_semantics: "문헌 경로 · 개념 의미 미해결", documented_with_unresolved_conditions: "문헌 경로 · 측정 조건 미해결", documented_within_existing_acceptance: "기존 승인 범위의 문헌 경로", provisional_documented_sequence: "문헌에 기록된 잠정 순서"
  };
  const translated = (v) => SCIENCE_STATUS[v] || CATEGORY[v] || RELATION[v] || clean(v).replaceAll("_", " ");
  const conceptName = (c) => c?.canonical_name || c?.canonical_display_name || c?.label || c?.id || "미정규화";
  const nodeName = (id) => state.nodes.get(id)?.label || id;
  const edgeAudit = (e) => e.scientific_audit || state.audits.get(e.id) || {};
  const detailItems = (items) => ids(items).map(v => typeof v === "string" ? v : v.message || (v.gap ? `${v.gap}: ${v.reason || v.detail || ""}` : v.reason || v.detail || v.description) || JSON.stringify(v));
  const listHTML = (items) => detailItems(items).length ? `<ul class="scientific-list">${detailItems(items).map(x => `<li>${escaped(x)}</li>`).join("")}</ul>` : '<p class="small-note">별도 항목 없음</p>';
  function compactTypes(types) {
    const groups=[]; for(const type of types){const previous=groups[groups.length-1];if(previous?.type===type)previous.count++;else groups.push({type,count:1});}
    return groups.map(x=>`${x.type}${x.count>1?" × "+x.count:""}`).join(" → ");
  }
  function initializeScience() {
    const normalization = state.graph.normalization || {};
    state.concepts = new Map(records(normalization.concepts).map(c => [c.id || c.canonical_concept_id, c]));
    state.audits = new Map(records(state.graph.scientific_audit?.edge_audits).map(a => [a.edge_id, a]));
    state.packets = new Map(records(state.graph.scientific_audit?.review_packets).map(p => [p.edge_id || p.id, p]));
    const paths = [...records(state.graph.path_audit?.longest_human_accepted_partial_paths), ...records(state.graph.path_audit?.maximal_candidate_paths || state.graph.path_audit?.candidate_paths), ...records(state.graph.path_audit?.longest_partial_paths)];
    state.paths = new Map(paths.map((p, i) => [p.id || `path-${i}`, p]));
    $("conceptNavCount").textContent = state.concepts.size;
    $("reviewNavCount").textContent = state.packets.size;
    $("causalCount").textContent = state.graph.stats?.validated_causal_edges ?? 0;
    $("pathSelect").replaceChildren(new Option("경로 선택 · 인과 검증과 별개", ""));
    for (const [id, p] of state.paths) {
      const specimen = state.specimens.get(p.specimen_id)?.label || p.specimen_id || "시편 미확인";
      const types = compactTypes(ids(p.path_types).length ? p.path_types : ids(p.node_ids).map(n => state.nodes.get(n)?.type));
      const classification = p.human_accepted_entire_path ? "승인 부분 경로" : /partial/i.test(p.classification || "") ? "잠정 부분 경로" : "PSP 후보 · 조건 미해결";
      $("pathSelect").add(new Option(`${classification} · ${specimen} · ${types}`, id));
    }
    const categories = [...new Set([...state.audits.values()].map(a => a.category).filter(Boolean))];
    setOptions($("reviewCategory"), categories.map(c => [c, translated(c)]), "모든 분류", "");
    renderConcepts(); renderReviewQueue();
  }
  function switchView(view) {
    if (view === "catalog" && state.demoRequested) view = "concepts";
    if (state.view !== view) clearSelection();
    state.view = view;
    if (view === "catalog") renderConcepts();
    for (const [name, id] of [["instances", "instanceView"], ["concepts", "conceptView"], ["review", "reviewView"]]) {
      $(id).classList.toggle("active", view === name); $(id).setAttribute("aria-pressed", String(view === name));
    }
    $("graphCanvas").hidden = view !== "instances" && !groupedView();
    $("pathToolbar").hidden = !!state.graph.corpus_preview || view !== "instances";
    $("pathBanner").hidden = view !== "instances" || !state.path;
    $("conceptPanel").hidden = view !== "catalog" && (view !== "concepts" || groupedView());
    $("reviewPanel").hidden = view !== "review";
    if (view === "instances" || groupedView()) requestAnimationFrame(fitGraph);
    else { $("viewModeLabel").textContent = view !== "review" ? "CONCEPT / INSTANCE NORMALIZATION" : "SCIENTIFIC EDGE AUDIT"; $("viewTitle").textContent = view !== "review" ? "정규 개념과 구분된 실험 기록" : "인간 검토 대기열"; $("viewCount").textContent = view !== "review" ? `${state.concepts.size} 개념 · ${state.nodes.size} 인스턴스` : `${state.packets.size} 표본 · 228개 전체 감사`; }
    if (view === "instances" || groupedView()) applyFilters();
  }
  function renderConcepts() {
    if (!state.graph || (state.graph.corpus_preview && state.view !== "catalog")) return;
    const n = state.graph.normalization || {}, query = $("conceptSearch").value.trim().toLowerCase(), type = $("conceptType").value;
    const concepts = [...state.concepts.values()].filter(c => ((!composition.selected.size && !state.graph.corpus_preview) || ids(c.instance_ids).some(id => compositionAllows(state.nodes.get(id) || state.edges.get(id)))) && (!type || (c.type || c.concept_type) === type) && (!query || [conceptName(c), ...ids(c.original_expressions), ...ids(c.accepted_aliases)].join(" ").toLowerCase().includes(query)))
      .sort((a, b) => ids(b.instance_ids).length - ids(a.instance_ids).length || conceptName(a).localeCompare(conceptName(b)));
    const nodeConcepts = [...state.concepts.values()].filter(c => c.type !== "Relation" && ids(c.instance_ids).length).length;
    $("normalizationMetrics").innerHTML = `<span><strong>${state.nodes.size}</strong> 원본 노드 언급</span><span><strong>${nodeConcepts}</strong> 인스턴스 보유 개념</span><span><strong>${state.nodes.size}</strong> 구분된 인스턴스</span><span class="small-note">개념 수 감소는 정확도 향상의 증거가 아닙니다.</span>`;
    $("conceptList").innerHTML = concepts.map(c => {
      const instances = ids(c.instance_ids).map(id => state.nodes.get(id) || state.edges.get(id)).filter(r => r && compositionAllows(r));
      const parents = ids(c.parent_ids).map(id => state.concepts.get(id)).filter(Boolean);
      return `<details class="concept-card" data-concept-id="${escaped(c.id || c.canonical_concept_id)}"><summary><span class="concept-type">${escaped(c.type || c.concept_type)}</span><strong>${escaped(conceptName(c))}</strong><span class="instance-count">${instances.length} ${c.type === "Relation" ? "연결" : "인스턴스"}</span></summary><div class="concept-body"><p>${escaped(c.definition)}</p><p class="concept-aliases"><b>원본 표현</b> ${ids(c.original_expressions).map(escaped).join(" · ") || "상위 개념"}</p><p class="concept-aliases"><b>인정 별칭</b> ${ids(c.accepted_aliases).map(escaped).join(" · ") || "별칭 병합 없음"}</p>${parents.length ? `<p class="concept-aliases"><b>상위 개념</b> ${parents.map(p => `<button data-parent-concept="${escaped(p.id)}">${escaped(conceptName(p))}</button>`).join(" · ")}</p>` : ""}<p class="concept-rule">${escaped(c.normalization_rule?.description || c.normalization_rule || c.normalization_status || "명시적 규칙 매핑")}</p><div class="concept-instances">${instances.map(r => {
        const sources = ids(r.source_ids).map(id => state.sources.get(id)?.paper_id || id).join(", ");
        const specimen = state.specimens.get(r.specimen_id)?.label || r.specimen_id || "별도 시편 정보 참조";
        return `<button class="instance-row" data-open-${state.nodes.has(r.id) ? "instance" : "edge"}="${escaped(r.id)}"><span>${escaped(r.label || r.relation)}</span><small>Paper ${escaped(sources)} · ${escaped(specimen)} · ${escaped(statusText(r))}</small><small>${escaped(r.id)}</small></button>`;
      }).join("") || '<p class="small-note">분류용 상위 개념이며 실험 인스턴스를 새로 만들지 않습니다.</p>'}</div>${rawDetails(c, "개념 정의·규칙·가역 매핑 정보")}</div></details>`;
    }).join("") || '<p class="notice">해당하는 개념이 없습니다.</p>';
    $("conceptList").querySelectorAll("[data-open-instance]").forEach(b => b.addEventListener("click", () => openInstance(b.dataset.openInstance)));
    $("conceptList").querySelectorAll("[data-open-edge]").forEach(b => b.addEventListener("click", () => openEdge(b.dataset.openEdge)));
    $("conceptList").querySelectorAll("[data-parent-concept]").forEach(b => b.addEventListener("click", () => openConcept(b.dataset.parentConcept)));
    $("ambiguityCount").textContent = records(n.ambiguous_queue).length;
    $("ambiguityList").innerHTML = records(n.ambiguous_queue).map(a => `<article class="ambiguity-card"><strong>${escaped(a.reason || a.id)}</strong>${listHTML(a.limitations || [])}<p>${escaped(a.proposed_disposition || "인간 검토 대기")}</p>${ids(a.node_ids).map(id => `<button data-ambiguous-instance="${escaped(id)}">${escaped(nodeName(id))}</button>`).join("")}${rawDetails(a, "정규화 검토 패킷")}</article>`).join("") || '<p>정규화 검토 대기 항목이 없습니다.</p>';
    $("ambiguityList").querySelectorAll("[data-ambiguous-instance]").forEach(b => b.addEventListener("click", () => openInstance(b.dataset.ambiguousInstance)));
  }
  function openConcept(id) {
    const c = state.concepts.get(id); if (!c) return;
    $("conceptSearch").value = conceptName(c); $("conceptType").value = ""; renderConcepts(); switchView(state.graph.corpus_preview ? "catalog" : "concepts");
    const card = [...$("conceptList").querySelectorAll("details")].find(d => d.dataset.conceptId === id);
    if (card) { card.open = true; card.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    announce(`${conceptName(c)} 개념의 개별 인스턴스를 펼쳤습니다.`);
  }
  function setInstanceScope(record) {
    clearPath(); $("searchInput").value = ""; $("propertyFilter").value = "";
    $("validatedFilter").checked = true; $("provisionalFilter").checked = true;
    $("materialFilter").value = nodeMaterial(record); $("specimenFilter").value = ""; updateOptions();
    $("specimenFilter").value = record.specimen_id || ""; updateOptions(); switchView("instances");
  }
  function openInstance(id) { const n = state.nodes.get(id); if (!n || !compositionAllows(n)) { announce("현재 원소 필터의 논문 범위를 벗어난 기록입니다."); return; } setInstanceScope(n); select("node", id); $("inspectorContent").scrollIntoView({ block: "nearest" }); }
  function openEdge(id) { const e = state.edges.get(id); if (!e || !compositionAllows(e)) { announce("현재 원소 필터의 논문 범위를 벗어난 관계입니다."); return; } setInstanceScope(state.nodes.get(e.source)); select("edge", id); }
  function conceptIdentityHTML(node) {
    const c = state.concepts.get(node.canonical_concept_id);
    if (!c) return "";
    return `<section class="detail-section concept-identity"><h3>정규 개념 / 실험 인스턴스</h3><button data-show-concept="${escaped(c.id)}" class="concept-link">${escaped(conceptName(c))} <span>${ids(c.instance_ids).filter(id=>compositionAllows(state.nodes.get(id) || state.edges.get(id))).length} 인스턴스</span></button><p>현재 선택은 이 시편의 개별 기록입니다. 개념이 같아도 서로 다른 실험은 연결하지 않습니다.</p>${dataList({ "instance ID": node.id, "원본 표현": node.data?.raw_operation || node.data?.raw_quantity || node.label, "정규화 상태": node.normalization_status })}</section>`;
  }
  function applicabilityHTML(record, endpoints) {
    const sourceIDs = [...new Set(ids(record.source_ids))], specimenIDs = [...new Set(endpoints.flatMap(specimenIds))];
    return `<section class="detail-section applicability"><h3>출처와 시편 적용 범위</h3>${dataList({ "source paper": sourceIDs.map(id => { const s = state.sources.get(id); return s ? `Paper ${s.paper_id} · ${s.doi || s.id}` : id; }).join("\n"), "specimen": specimenIDs.map(id => `${state.specimens.get(id)?.label || "미확인"} · ${id}`).join("\n"), "material system": [...new Set(endpoints.map(nodeMaterial))].join(" / "), "적용 제한": "기록된 재료·조건 그룹 범위. 개별 coupon 동일성은 별도 검증 대상." })}</section>`;
  }
  function edgeReviewHTML(edge) {
    const audit = edgeAudit(edge), packet = state.packets.get(edge.id), flags = audit.review_flags || [];
    return `<section class="detail-section"><h3>GPT Review · 별도 평가 원장</h3>${llmBadge(edge)}${state.packets.has(edge.id)?`<p><a href="/gpt-review.html?target=${encodeURIComponent(edge.id)}">GPT 근거·판정·미해결 제한 보기 ↗</a></p>`:"<p>현재 검토 배치 밖의 관계입니다. 원본 상태를 유지합니다.</p>"}${edge.llm_review?.latest_event_id?rawDetails(edge.llm_review,"전체 LLM 평가 이력 (인간 승인 아님)"):"<p>GPT 평가 없음</p>"}</section><section class="detail-section"><h3>인간 검토</h3>${reviewBadge(edge)}${state.packets.has(edge.id)?`<p><a href="/review.html?target=${encodeURIComponent(edge.id)}">선택적 인간 검토 ↗</a></p>`:"<p>현재 30개 관계 검토 표본 밖의 연결입니다.</p>"}${edge.human_review ? rawDetails(edge.human_review,"범위별 판정과 append-only 이력") : "<p>기존 상태 유지 · 새 판정 없음</p>"}<p class="small-note">전사·구조·연관성·정량 비교 판정은 별도이며 인과 승인이 아닙니다.</p></section><section class="detail-section edge-review" id="selectedEdgeReview"><h3>과학적 관계 검토 ${packet ? '<span class="sample-badge">30개 층화 표본</span>' : ""}</h3><div class="badges"><span class="badge">${escaped(audit.category_label || translated(audit.category) || translated(edge.relation))}</span><span class="badge provisional">${escaped(translated(audit.support_status) || "과학적 검토 대기")}</span></div><p>${escaped(audit.scientific_interpretation || "원본에서 명시한 구조적 참조이며 인과적 효과를 의미하지 않습니다.")}</p>${flags.length ? `<div class="review-issues"><strong>미해결 / 적용 범위 확인</strong>${listHTML(flags)}</div>` : '<p class="small-note">추가 자동 오류 플래그 없음. 독립적인 과학적 검증 완료를 뜻하지 않습니다.</p>'}<div class="review-disposition"><strong>검토 제안</strong><p>${escaped(translated(audit.proposed_disposition) || "원문·조건·시편 확인 후 인간 판단")}</p><small>기존 감사 제안입니다. 새 인간 판정은 위 v0.2 검토 이력에서 확인하세요.</small></div>${rawDetails(audit, "전체 관계 감사·조건·제한")}${packet ? rawDetails(packet, "정확한 evidence span을 포함한 검토 패킷") : ""}</section>`;
  }
  function renderReviewQueue() {
    if (!state.graph) return;
    const audits = [...state.audits.values()], counts = new Map();
    for (const a of audits) counts.set(a.category, (counts.get(a.category) || 0) + 1);
    $("auditSummary").innerHTML = [...counts].map(([type, count]) => `<span><strong>${count}</strong>${escaped(translated(type))}</span>`).join("") + `<span><strong>0</strong>새 인간 승인</span><span><strong>${state.graph.stats?.validated_causal_edges ?? 0}</strong>인과 검증 연결</span>`;
    const category = $("reviewCategory").value;
    const packets = [...state.packets.entries()].filter(([id]) => compositionAllows(state.edges.get(id)) && (!category || edgeAudit(state.edges.get(id) || { id }).category === category));
    $("reviewList").innerHTML = packets.map(([id, packet], i) => { const e = state.edges.get(id); if (!e) return ""; const a = edgeAudit(e);
      return `<article class="review-card"><div class="review-card-top"><span>${String(i + 1).padStart(2, "0")} · ${escaped(a.category_label || translated(a.category))}</span>${badge(e)}</div><h3>${escaped(translated(e.relation))}</h3><p class="review-endpoints">${escaped(nodeName(e.source))}<span>→</span>${escaped(nodeName(e.target))}</p><p>${escaped(a.scientific_interpretation || "원문과 연결 범위를 검토합니다.")}</p><div class="review-scope">${escaped(ids(e.source_ids).join(" · "))} · ${escaped(state.specimens.get(e.specimen_id)?.label || e.specimen_id || "시편 확인 필요")}</div>${ids(a.review_flags).length ? `<div class="queue-flags">${escaped(detailItems(a.review_flags).slice(0, 2).join(" · "))}</div>` : ""}<button class="button" data-review-edge="${escaped(id)}">근거와 검토 패킷 열기</button><small class="review-proposal">제안: ${escaped(translated(a.proposed_disposition) || "검토 대기")}</small></article>`;
    }).join("");
    $("reviewList").querySelectorAll("[data-review-edge]").forEach(b => b.addEventListener("click", () => openEdge(b.dataset.reviewEdge)));
  }
  function clearPath() { state.path = null; state.corpusForward = ""; $("pathSelect").value = ""; $("pathBanner").hidden = true; $("pathDetails").disabled = true; }
  function choosePath(id) {
    if (!id) { clearPath(); applyFilters(); return; }
    const path = state.paths.get(id); if (!path) return; if (!ids(path.node_ids).every(n => compositionAllows(state.nodes.get(n)))) { $("pathSelect").value = ""; announce("현재 원소 필터의 논문 범위를 벗어난 경로입니다."); return; }
    const first = state.nodes.get(ids(path.node_ids)[0]); if (!first) return;
    setInstanceScope(first); state.path = path; state.selected = null; $("pathSelect").value = id; $("pathDetails").disabled = false;
    $("pathBanner").hidden = false; $("pathBanner").textContent = `${translated(path.classification)} · ${translated(path.support_status)} — 문헌의 경로를 강조합니다. 인과 또는 조건 일치를 새로 인정하지 않습니다.`;
    highlight(); renderPathInspector(path);
  }
  function renderPathInspector(path) {
    $("inspectorContent").innerHTML = `<span class="detail-type">DOCUMENTED PATH AUDIT</span><h2 class="detail-heading">${escaped(compactTypes(ids(path.path_types)) || "문헌의 부분 PSPP 경로")}</h2><div class="badges"><span class="badge provisional">${escaped(translated(path.support_status))}</span></div><p class="notice">강조한 선은 이미 존재하는 관계입니다. 미해결 조건은 유지되며 새로운 인과 연결을 만들지 않았습니다.</p><section class="detail-section"><h3>경로의 기록</h3><ol class="path-nodes">${ids(path.node_ids).map(id => `<li><button data-path-node="${escaped(id)}">${escaped(nodeName(id))}</button></li>`).join("")}</ol></section><section class="detail-section"><h3>검증과 적용 범위</h3>${dataList(path.checks || {})}${dataList({ classification: translated(path.classification), specimen: path.specimen_id, sources: ids(path.source_ids).join(", ") })}</section><section class="detail-section"><h3>조건과 한계</h3>${listHTML(path.limitations || [])}${rawDetails(path, "전체 경로 감사")}</section><section class="detail-section"><h3>누락된 연결</h3>${listHTML(state.graph.path_audit?.missing_connections || [])}</section>`;
    $("inspectorContent").querySelectorAll("[data-path-node]").forEach(b => b.addEventListener("click", () => select("node", b.dataset.pathNode)));
    $("clearSelection").hidden = false;
  }
  function compositionAllows(record) {
    if (!record) return false;
    if (state.demoRequested && !state.demoIds?.has(record.id)) return false;
    if (!composition.index) return true;
    const sources = ids(record.source_ids?.length ? record.source_ids : record.source_id);
    const allowedSource = id => composition.paperIDs.has(composition.index.source_to_paper?.[id] || id);
    if (state.graph.corpus_preview) {
      const paper = $("corpusSource").value;
      return sources.length === 1 && (!paper || sources[0] === paper)
        && (!composition.selected.size || allowedSource(sources[0]));
    }
    const exactSourceEvidence = ids(record.evidence_ids).some(id => { const e=state.evidence.get(id);return e && allowedSource(e.source_id) && e.quote_exact_match && e.quote; });
    return sources.length > 0 && sources.every(allowedSource) && exactSourceEvidence;
  }
  const numericPaperOrder = new Intl.Collator("en", {numeric:true, sensitivity:"variant"});
  function comparePaperIds(a, b) {
    const paperId = id => String(state.sources.get(id)?.paper_id ?? String(id).replace(/^src:/, ""));
    const x = paperId(a), y = paperId(b);
    const byKind = Number(!/^\d/.test(x)) - Number(!/^\d/.test(y));
    return byKind || numericPaperOrder.compare(x, y) || x.localeCompare(y) || String(a).localeCompare(String(b));
  }
  function matchCompositions(symbols = [...composition.selected], mode = composition.mode) {
    const entries = records(composition.index?.entries).filter(e => e.source_role === "original_experiment").sort((a,b) => comparePaperIds(a.paper_ids[0], b.paper_ids[0]));
    if (!symbols.length) return entries;
    return entries.filter(e => e.indexable === true && (mode === "AND" ? symbols.every(s => e.elements.includes(s)) : symbols.some(s => e.elements.includes(s))));
  }
  function frequency(symbol) { return composition.index?.element_counts?.[symbol] || {paper_count:0, paper_ids:[], composition_count:0}; }
  function elementTemperature(e) {
    const m=e.melting_point || {};
    return m.value == null ? "녹는점 미제공" : `${m.value.toLocaleString("en-US")} ${m.unit || "K"}${m.status === "condition_dependent" ? " †" : ""}`;
  }
  function safeLink(url, label) { return /^https?:\/\//i.test(url || "") ? `<a href="${escaped(url)}" target="_blank" rel="noopener noreferrer">${escaped(label)}</a>` : escaped(label); }
  function initializeComposition() {
    const extension = state.graph.composition_explorer;
    if (!extension?.reference?.elements || !extension?.index) throw new Error("검증된 원소 참조표 또는 조성 색인이 없습니다.");
    composition.reference = extension.reference; composition.index = extension.index;
    composition.elements = new Map(extension.reference.elements.map(e => [e.symbol,e]));
    composition.matches = matchCompositions(); composition.paperIDs = new Set(composition.matches.flatMap(e => e.paper_ids));
    const denominator = Number(composition.index.corpus?.indexed_paper_count || 0);
    $("indexedPaperCount").textContent = denominator;
    renderPeriodicTable(); renderCompositionResults(); renderElementDetails(composition.focus);
    const scale = composition.reference.color_scale || {};
    const first = extension.reference.elements.find(e => e.color_parameters?.scale_min_K != null);
    const min = first?.color_parameters.scale_min_K ?? scale.min_K;
    const max = first?.color_parameters.scale_max_K ?? scale.max_K;
    $("meltingMin").textContent = `${min ?? "최저"} K`;
    $("meltingMax").textContent = `${max ?? "최고"} K`;
    $("frequencyLegend").innerHTML = matdreamsFrequencyTicks(denominator).map(n=>{ const color=matdreamsElementColor({color_parameters:{hue:30,lightness:54,missing:false}},n,denominator);return `<span><i style="background:${color.css}"></i>${n} / ${denominator}</span>`; }).join("");
    const {elements, ...metadata}=composition.reference;
    $("referenceMetadata").innerHTML = `${dataList({"참조 원소":elements.length,"등록 논문 분모":denominator,"빈도 범위":"원문으로 뒷받침된 실험 조성 · 논문별 중복 제거","선택 기본값":"AND · 하나의 공통 조성에 모든 선택 원소","후보 범위":"일치 논문의 전체 근거 · 재료·시편·상태 필터가 표시 범위를 추가로 제한"})}${rawDetails(metadata,"원소 데이터 버전·URL·검색일·SHA256·색상 정책")}${rawDetails(composition.index.corpus,"색인된 논문 범위")}${rawDetails(extension.policy || {},"과학적 필터링 정책")}`;
    renderIndexReview();
    window.MatdreamsCompositionExplorer = Object.freeze({
      match: (symbols, mode="AND") => { const matches=matchCompositions(symbols,mode);return {composition_ids:matches.map(e=>e.id),paper_ids:[...new Set(matches.flatMap(e=>e.paper_ids))].sort(comparePaperIds)}; },
      state: () => ({selected:[...composition.selected], mode:composition.mode, paper_ids:[...composition.paperIDs].sort(comparePaperIds), composition_ids:composition.matches.map(e=>e.id), visible_node_ids:[...state.positions.keys()],visible_edge_ids:state.filteredEdges.filter(e=>state.positions.has(e.source)&&state.positions.has(e.target)).map(e=>e.id)}),
      referenceColor: (symbol,n,N=denominator) => matdreamsElementColor(composition.elements.get(symbol),n,N)
    });
  }
  function renderIndexReview() {
    const summary=composition.index.summary || {}, partial=ids(summary.unresolved_entry_ids), fractions=ids(summary.fractions_unresolved_entry_ids);
    $("unresolvedCompositionCount").textContent=partial.length;$("unresolvedFractionCount").textContent=fractions.length;
    const reviewIDs=new Set([...partial,...fractions]);
    const statuses={partial:"부분 조성 · 확인된 원소만 색인",unresolved:"원소 구성 미해결",membership_resolved_fractions_unresolved:"원소 구성 확인 · 분율 미해결"};
    $("indexReviewList").innerHTML=records(composition.index.entries).filter(entry=>reviewIDs.has(entry.id)).map(entry=>`<article class="index-review-card" data-index-review-id="${escaped(entry.id)}"><h3>${escaped(entry.original_expression||entry.original_label||entry.original_node_id)}</h3><div class="index-review-status">${escaped(statuses[entry.parse_status]||entry.parse_status)} · ${entry.indexable?"근거 있는 원소만 검색 가능":"원소 검색 제외"}</div>${dataList({"원본 기록 ID":entry.original_node_id,"시편":entry.specimen_id,"출처 논문":ids(entry.paper_ids).join(" · "),"조성 종류 / 분율 기준":`${entry.original_composition?.kind||"미기록"} / ${readable(entry.original_composition?.basis)}`,"확인된 원소":ids(entry.elements).join(" · ")||"없음","미해결 원소":ids(entry.unresolved_elements).join(" · ")||"별도 원소 미기록","명시적 0 제외":ids(entry.excluded_zero_elements).join(" · ")||"없음","색인 판정 규칙":entry.rule,"조성식 판정":`${entry.formula_parse?.status||"미기록"}: ${entry.formula_parse?.reason||""}`})}<h4>제한사항과 검토 근거</h4>${listHTML(entry.limitations||[])}<p class="index-review-evidence">근거 ID: ${escaped(ids(entry.verified_composition_evidence_ids||entry.evidence_ids).join(" · "))}</p><button type="button" class="text-button" data-index-review-node="${escaped(entry.original_node_id)}">원본 조성·근거 패널 열기</button></article>`).join("")||'<p class="small-note">보고된 미해결 색인 항목이 없습니다.</p>';
    $("indexReviewList").querySelectorAll("[data-index-review-node]").forEach(button=>button.addEventListener("click",()=>{openInstance(button.dataset.indexReviewNode);$("systemGraph").scrollIntoView({block:"start"});}));
  }
  function renderPeriodicTable() {
    const N=composition.index.corpus.indexed_paper_count, table=$("periodicTable");
    let html = Array.from({length:18},(_,i)=>`<span class="group-number" style="grid-column:${i+1};grid-row:1">${i+1}</span>`).join("");
    html += `<div class="periodic-center-note"><strong>원소 → 조성 → 논문 → 근거</strong><span>같은 원소를 공유해도 서로 다른 실험은 합쳐지지 않습니다.</span><small>원소 위에서 방향키로 이동 · Enter / Space로 선택</small></div>`;
    for (const e of composition.elements.values()) {
      const count=frequency(e.symbol).paper_count, color=matdreamsElementColor(e,count,N), selected=composition.selected.has(e.symbol);
      const row=e.display_row, column=e.display_column ?? e.column;
      html+=`<button type="button" class="element-cell${selected?" selected":""}${color.missing?" missing":""}${count?" indexed":" zero-frequency"}${e.melting_point?.status==="condition_dependent"?" condition-dependent":""}" data-symbol="${e.symbol}" data-atomic-number="${e.atomic_number}" data-paper-count="${count}" data-hue="${color.hue ?? ""}" data-saturation="${color.saturation}" data-lightness="${color.lightness}" data-row="${row}" data-column="${column}" style="grid-row:${row+1};grid-column:${column};--element-bg:${color.css};--element-fg:${color.foreground}" aria-pressed="${selected}" aria-label="${escaped(`${e.name} ${e.symbol}, 원자번호 ${e.atomic_number}, ${elementTemperature(e)}, 원문 실험 조성 논문 ${count}/${N}`)}" tabindex="${e.symbol===composition.focus?0:-1}" title="${escaped(`${e.name} · ${elementTemperature(e)} · 원문 실험 조성 ${count}/${N} papers · 문헌 비교 ${frequency(e.symbol).literature_paper_count || 0}별도`)}"><span class="atomic-number">${e.atomic_number}</span><strong>${e.symbol}</strong><span class="element-count">${count}${e.melting_point?.status==="condition_dependent"?" †":color.missing?" ?":""}</span></button>`;
    }
    html+=`<span class="series-slot" style="grid-row:7;grid-column:3">57–71</span><span class="series-slot" style="grid-row:8;grid-column:3">89–103</span><span class="series-label" style="grid-row:10;grid-column:1 / span 2">란타넘족 · 57–71</span><span class="series-label" style="grid-row:11;grid-column:1 / span 2">악티늄족 · 89–103</span>`;
    table.innerHTML=html;
    table.querySelectorAll("[data-symbol]").forEach(button=>{
      button.addEventListener("click",()=>toggleElement(button.dataset.symbol));
      button.addEventListener("focus",()=>{composition.focus=button.dataset.symbol;table.querySelectorAll("[data-symbol]").forEach(b=>b.tabIndex=b===button?0:-1);renderElementDetails(composition.focus);});
      button.addEventListener("keydown",event=>moveElementFocus(event,button));
    });
  }
  function moveElementFocus(event, button) {
    if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key)) return;
    event.preventDefault(); const buttons=[...$("periodicTable").querySelectorAll("[data-symbol]")];
    const row=Number(button.dataset.row), col=Number(button.dataset.column);
    let candidates=buttons.filter(b=>b!==button), next;
    if (["Home","End"].includes(event.key)) { candidates=buttons.filter(b=>Number(b.dataset.row)===row).sort((a,b)=>Number(a.dataset.column)-Number(b.dataset.column));next=event.key==="Home"?candidates[0]:candidates.at(-1); }
    else {
      const horizontal=["ArrowLeft","ArrowRight"].includes(event.key), positive=["ArrowRight","ArrowDown"].includes(event.key);
      candidates=candidates.filter(b=>horizontal?Number(b.dataset.row)===row && (positive?Number(b.dataset.column)>col:Number(b.dataset.column)<col):(positive?Number(b.dataset.row)>row:Number(b.dataset.row)<row));
      candidates.sort((a,b)=>{ const distance=x=>horizontal?Math.abs(Number(x.dataset.column)-col):Math.abs(Number(x.dataset.row)-row)*100+Math.abs(Number(x.dataset.column)-col);return distance(a)-distance(b); });next=candidates[0];
    }
    if(next){next.focus();next.scrollIntoView({block:"nearest",inline:"nearest"});}
  }
  function toggleElement(symbol) {
    composition.focus=symbol;
    composition.selected.has(symbol)?composition.selected.delete(symbol):composition.selected.add(symbol);
    applyCompositionSelection();
    const button=$("periodicTable").querySelector(`[data-symbol="${symbol}"]`);if(button)button.focus({preventScroll:true});
  }
  function applyCompositionSelection() {
    composition.matches=matchCompositions(); composition.paperIDs=new Set(composition.matches.flatMap(e=>e.paper_ids));
    clearPath();clearSelection();$("searchInput").value="";$("materialFilter").value="";$("specimenFilter").value="";$("propertyFilter").value="";
    if ($("corpusSource")) setCorpusSources();
    updateOptions(); renderPeriodicTable();renderCompositionResults();renderElementDetails(composition.focus);
    renderConcepts();renderReviewQueue();
    for(const option of $("pathSelect").options){const path=state.paths.get(option.value);option.disabled=!!path && !ids(path.node_ids).every(id=>compositionAllows(state.nodes.get(id)));}
    switchView(state.graph.corpus_preview ? "concepts" : "instances");
    announce(`${[...composition.selected].join(" · ") || "전체 원소"}, ${composition.mode}. ${composition.paperIDs.size}개 논문, ${composition.matches.length}개 조성 기록.`);
  }
  function renderCompositionResults() {
    $("matchingPaperCount").textContent=composition.paperIDs.size;$("matchingCompositionCount").textContent=composition.matches.length;
    $("clearElements").disabled=!composition.selected.size;$("compositionEmpty").hidden=composition.matches.length>0;
    $("elementChips").innerHTML=composition.selected.size?[...composition.selected].map(s=>`<button class="element-chip" type="button" data-remove-element="${s}" aria-label="${s} 선택 해제">${s}<span aria-hidden="true">×</span></button>`).join(""):'<span class="no-element-selection">원소를 선택해 논문을 좁혀보세요</span>';
    $("elementChips").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>toggleElement(b.dataset.removeElement)));
    for(const mode of ["AND","OR"]){const b=$(mode==="AND"?"elementAnd":"elementOr");b.classList.toggle("active",composition.mode===mode);b.setAttribute("aria-pressed",String(composition.mode===mode));}
    $("compositionScope").textContent=`논문 단위 보기 · 후보 범위는 일치 논문의 전체 근거입니다. 아래 재료·시편·상태 필터가 표시 범위를 추가로 좁힙니다. ${composition.mode==="AND"?"선택 원소 모두가 하나의 공통 조성에 있어야 합니다.":"선택 원소 중 하나 이상이 조성에 있으면 일치합니다."}`;
    $("matchingPaperList").innerHTML=[...composition.paperIDs].sort(comparePaperIds).map(id=>{
      const source=state.sources.get(id)||{},entries=composition.matches.filter(e=>e.paper_ids.includes(id));
      const pdf = "";
      return `<article class="matching-paper" data-source-id="${escaped(id)}"><h3>${escaped(source.title||`Paper ${source.paper_id||id}`)}</h3><p>${escaped(id)} · ${safeLink(source.doi?`https://doi.org/${source.doi}`:"",source.doi||"DOI 기록 참조")} · ${entries.length}개 조성</p>${pdf}<details><summary>원본 조성 기록 ${entries.length}개</summary>${entries.map(e=>`<button type="button" data-composition-node="${escaped(e.original_node_id)}" data-composition-edge="${escaped(e.original_edge_id)}"><strong>${escaped(e.original_expression||nodeName(e.original_node_id))}</strong><span>${escaped(e.specimen_id)} · ${escaped(e.elements.join(" · "))}</span></button>`).join("")}</details></article>`;
    }).join("")||'<p class="small-note">일치 논문 없음. 근거가 없는 조성은 추정하지 않습니다.</p>';
    $("matchingPaperList").querySelectorAll("[data-composition-node]").forEach(b=>b.addEventListener("click",()=>openCompositionRecord(b.dataset.compositionNode, b.dataset.compositionEdge)));
  }
  function renderElementDetails(symbol) {
    const e=composition.elements.get(symbol);if(!e)return;
    const f=frequency(symbol),m=e.melting_point||{},inSelection=composition.matches.filter(entry=>entry.indexable&&entry.elements.includes(symbol));
    const examples=inSelection.slice(0,4);
    $("elementDetails").innerHTML=`<span class="eyebrow">ELEMENT REFERENCE · PURE ELEMENT</span><div class="element-detail-title"><strong>${e.symbol}</strong><div><h2>${escaped(e.name)}</h2><span>원자번호 ${e.atomic_number} · ${escaped(e.category)}</span></div></div><div class="element-temperature">${escaped(elementTemperature(e))}</div><p class="element-status">${m.status==="condition_dependent"?"† 조건 의존 값 · 압력, 동소체 또는 상변화 구분 확인":m.value==null?"참조 데이터에 값이 없습니다. 온도를 추정하지 않습니다.":"출처에 보고된 순수 원소 값"}</p><div class="element-detail-counts"><span><strong>${f.paper_count} / ${composition.index.corpus.indexed_paper_count}</strong>원문 실험 조성 논문</span><span><strong>${inSelection.length}</strong>현재 일치 조성</span></div><p class="element-frequency-scope">분모는 전체 등록 논문 ${composition.index.corpus.indexed_paper_count}개입니다. 문헌 비교 조성 ${f.literature_paper_count || 0}개 논문 · 실험 역할 미확인 ${f.unresolved_role_paper_count || 0}개 논문은 별도 집계하며 채도에 합산하지 않습니다.</p><p class="element-source">${safeLink(m.source_url||composition.reference.source?.url,"녹는점 데이터 출처")}</p>${m.notes?`<p class="element-notes">${escaped(Array.isArray(m.notes)?m.notes.join(" · "):m.notes)}</p>`:""}<div class="element-compositions"><h3>현재 범위의 조성 기록</h3>${examples.map(entry=>`<button type="button" data-element-composition="${escaped(entry.original_node_id)}">${escaped(entry.original_expression||nodeName(entry.original_node_id))}<small>${escaped(entry.paper_ids.join(" · "))} · ${escaped(entry.specimen_id)}</small></button>`).join("")||'<p>현재 선택 범위에 해당하는 조성 없음</p>'}${inSelection.length>4?`<small>외 ${inSelection.length-4}개 · 일치 논문 목록에서 모두 확인</small>`:""}</div><p class="element-caution">순수 원소의 녹는점은 합금의 녹는점이나 공정 온도가 아닙니다. 색은 필터 범위와 관계없이 고정됩니다.</p>${rawDetails({element:e,frequency:f},"원소 참조·빈도·출처 상세")}`;
    $("elementDetails").querySelectorAll("[data-element-composition]").forEach(b=>b.addEventListener("click",()=>{
      const entry = examples.find(e => e.original_node_id === b.dataset.elementComposition);
      openCompositionRecord(b.dataset.elementComposition, entry?.original_edge_id);
    }));
  }
  function openCompositionRecord(node, edge) {
    if (edge) {
      const record = state.edges.get(edge);
      $("corpusSource").value = record.source_ids[0];
      updateOptions();
      openEdge(edge);
    } else openInstance(node);
    $("systemGraph").scrollIntoView({block:"start"});
  }
  function setCorpusSources(selected = "") {
    const papers = [...state.sources.values()].filter(s => !composition.selected.size || composition.paperIDs.has(s.id));
    setOptions($("corpusSource"), papers.sort((a,b)=>comparePaperIds(a.id,b.id)).map(s => [s.id, `${s.paper_id} · ${short(s.title, 75)}`]), "모든 논문", selected);
  }
  function initializeCorpus() {
    const m = state.graph.corpus_preview;
    const params = new URLSearchParams(location.search);
    state.demoRequested = params.has("demo");
    state.demoPaper = params.get("demo");
    state.demo = state.graph.checked_examples?.[state.demoPaper];
    if (state.demoRequested) {
      state.demoIds = new Set();
      for (const key of Object.keys(state.demo?.relations || {})) {
        const edge=state.edges.get(key);
        if (edge) [key,edge.source,edge.target].forEach(id=>state.demoIds.add(id));
      }
      document.body.classList.add("checked-demo");
      $("corpusSource").disabled = true;
      $("reviewView").hidden = true;
      $("inspectorContent").innerHTML = state.demo ? `<span class="eyebrow">PAPER ${escaped(state.demoPaper)}</span><h2>${escaped(state.demo.title)}</h2><p>${escaped(state.demo.scope)}</p><p>Select a concept or arrow to inspect the reported comparison.</p>` : "This source-checked selection is unavailable.";
    }
    if (state.demo) {
      $("viewModeLabel").lang="en";
      $("conceptView").firstChild.textContent = "Concepts ";
      $("instanceView").textContent = "Individual records";
      $("clearSelection").textContent = "Clear";
      $("graphHint").textContent = "Scroll to zoom · drag to pan · select a concept or relation";
      $("partialNotice").parentElement.hidden = true;
      $("inspectorContent").innerHTML = `<span class="eyebrow">EXPERIMENT</span><h2>${escaped(state.demo.scope)}</h2>
        <h3>Reported relations</h3>${Object.entries(state.demo.relations).map(([id,r]) =>
        `<button class="instance-row" data-checked-edge="${escaped(id)}"><strong>${escaped(r.label)}</strong><small>${escaped(r.kind)} · p. ${r.page}</small></button>`).join("")}`;
      $("inspectorContent").addEventListener("click", event => {
        const b = event.target.closest("[data-checked-edge]");
        if (b) select("edge", b.dataset.checkedEdge);
      });
    }
    if (state.demoRequested) emptyInspector = $("inspectorContent").innerHTML;
    const paper = state.demoRequested ? "src:"+state.demoPaper : params.has("paper") ? params.get("paper") : state.graph.default_view.source;
    setCorpusSources(paper);
    $("corpusSource").onchange = () => {
      clearPath(); clearSelection(); $("materialFilter").value = ""; $("propertyFilter").value = "";
      updateOptions(); renderConcepts(); switchView("concepts");
    };
    $("corpusCoverage").textContent = `전체 ${m.corpus_papers}편 · 잠정 관계 ${m.corpus_relations.toLocaleString()}건 | 그래프 탐색 ${m.chart_papers}편 · ${m.chart_relations.toLocaleString()}건 | 원문 원소 조합 ${m.composition_papers}편 | 미확정 ${m.unresolved_candidates}건 · 표시 불가 ${m.undisplayable_relations}건 | 신규 인간 검토 ${m.new_human_reviewed_relations}건`;
    if (m.semantic_papers) {
      $("corpusCoverage").textContent = `Indexed sources: ${m.corpus_papers} · With relations: ${m.chart_papers} · Relations: ${m.chart_relations.toLocaleString()} · Literature layer: ${m.semantic_papers} papers / ${m.semantic_relations.toLocaleString()} relations`;
    }
    $("corpusCoverage").title = `${m.version}\nCheckpoint SHA-256 ${m.checkpoint_sha256}\nRuntime SHA-256 ${m.runtime_sha256}`;
    $("snapshotLabel").textContent = `Corpus checkpoint · ${m.checkpoint_sha256.slice(0, 12)}`;
    $("snapshotLabel").title = m.checkpoint_sha256;
    $("pathToolbar").hidden = true;
    $("unresolvedCompositionReview").closest(".index-review").hidden = true;
    $("reviewIntro").textContent = "Graph records show provisional model assessment, cited paper and evidence location. The source link opens the publisher record.";
  }
  $("elementAnd").addEventListener("click",()=>{composition.mode="AND";applyCompositionSelection();});
  $("elementOr").addEventListener("click",()=>{composition.mode="OR";applyCompositionSelection();});
  $("clearElements").addEventListener("click",()=>{composition.selected.clear();applyCompositionSelection();});
  async function loadGraph() {
    $("loadingState").hidden = false; $("errorState").hidden = true; $("emptyState").hidden = true;
    try {
      let data = window.MATDREAMS_GRAPH;
      if (!data) { const response = await fetch("./data/index.json", { cache: "no-store" }); if (!response.ok) throw new Error(`서버 응답 ${response.status}. 실행 로그를 확인하세요.`); data = await response.json(); }
      if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error("그래프 스냅샷의 nodes / edges 형식을 확인할 수 없습니다.");
      state.graph = data;
      for (const field of ["nodes", "edges", "evidence", "sources", "specimens", "conditions"]) state[field] = new Map(records(data[field]).map((r) => [r.id, r]));
      initializeComposition(); initializeScience(); setSummary();
      if (data.corpus_preview) {
        initializeCorpus(); switchView("concepts");
        if (state.demoRequested) requestAnimationFrame(() => $("systemGraph").scrollIntoView());
      }
      updateOptions(!data.corpus_preview); applyFilters(); $("loadingState").hidden = true;
      if (data.default_view?.selected_node_id && state.filtered.some((n) => n.id === data.default_view.selected_node_id)) select("node", data.default_view.selected_node_id);
      const requested=new URLSearchParams(location.search).get("reviewTarget");
      if (requested && state.edges.has(requested)) openEdge(requested);
      else if(requested && state.nodes.has(requested)) openInstance(requested);
      $("llmRelationCounts").textContent=Object.entries(data.llm_review?.relation_counts||{}).map(([k,v])=>`${k}: ${v}`).join(" · ");
      $("reviewEventSummary").textContent=`새 검토 ${data.human_review?.event_count||0}건 · 범위별 인간 승인 ${data.human_review?.new_human_approvals||0}건 · 인과 승인 0건`;
      if (window.MATDREAMS_GRAPH) {
        $("storageBadge").innerHTML = "<i></i>Drive snapshot · Offline export";
        $("exportButton").addEventListener("click", (e) => { e.preventDefault(); const blob = new Blob([JSON.stringify(state.graph, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "matdreams-graph-provenance.json"; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
      } else if (!data.corpus_preview) {
        fetch("/api/status", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((status) => {
          if (!status) return;
          if (status.loaded_from) $("storageBadge").title = status.loaded_from;
          if (status.commit_id) {
            const stamp = state.graph.created_at ? new Date(state.graph.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }).replaceAll(" ", "") : "";
            $("snapshotLabel").textContent = `${/verified/i.test(status.loaded_from || "") ? "Drive 검증 완료" : "Drive 스냅샷"}${stamp ? " · " + stamp : ""}`;
            $("snapshotLabel").title = `${status.commit_id}${status.graph_sha256 ? "\nSHA256: " + status.graph_sha256 : ""}`;
          }
          if (status.graph_file_id) $("exportButton").title = `Drive artifact ${status.graph_file_id}`;
        }).catch(() => {});
      }
    } catch (err) { $("loadingState").hidden = true; $("errorState").hidden = false; $("errorText").textContent = err.message || "연결 오류"; $("viewTitle").textContent = "데이터 연결 확인 필요"; announce("그래프를 불러오지 못했습니다."); }
  }
  $("materialFilter").addEventListener("change", () => { clearPath(); if (state.view !== "instances" && !groupedView()) switchView("instances"); $("specimenFilter").value = ""; $("propertyFilter").value = ""; updateOptions(); applyFilters(); });
  $("specimenFilter").addEventListener("change", () => { clearPath(); if (state.view !== "instances" && !groupedView()) switchView("instances"); $("propertyFilter").value = ""; updateOptions(); applyFilters(); });
  $("propertyFilter").addEventListener("change", () => { clearPath(); if (state.view !== "instances" && !groupedView()) switchView("instances"); applyFilters(); });
  $("validatedFilter").addEventListener("change", () => { if (!groupedView()) switchView("instances"); applyFilters(); }); $("provisionalFilter").addEventListener("change", () => { if (!groupedView()) switchView("instances"); applyFilters(); });
  let searchTimer; $("searchInput").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { if (state.view !== "instances" && !groupedView()) switchView("instances"); applyFilters(); }, 120); });
  $("beginnerMode").addEventListener("click", () => setMode("beginner")); $("expertMode").addEventListener("click", () => setMode("expert"));
  $("resetFilters").addEventListener("click", resetFilters); $("emptyReset").addEventListener("click", resetFilters); $("clearSelection").addEventListener("click", clearSelection); $("retryButton").addEventListener("click", loadGraph);
  $("zoomIn").addEventListener("click", () => zoom(1.25)); $("zoomOut").addEventListener("click", () => zoom(.8)); $("fitGraph").addEventListener("click", fitGraph);
  $("graphSvg").addEventListener("wheel", (e) => { e.preventDefault(); const rect = $("graphSvg").getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0018), e.clientX - rect.left, e.clientY - rect.top); }, { passive: false });
  $("graphSvg").addEventListener("pointerdown", (e) => { if (e.button !== 0 || e.target.closest(".node,.edge")) return; state.drag = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false }; $("graphSvg").setPointerCapture(e.pointerId); $("graphSvg").classList.add("dragging"); });
  $("graphSvg").addEventListener("pointermove", (e) => { if (!state.drag) return; const dx = e.clientX - state.drag.x, dy = e.clientY - state.drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) state.drag.moved = true; state.tx = state.drag.tx + dx; state.ty = state.drag.ty + dy; transform(); });
  $("graphSvg").addEventListener("pointerup", () => { const moved = state.drag?.moved; $("graphSvg").classList.remove("dragging"); state.drag = null; if (!moved) clearSelection(); });
  $("graphSvg").addEventListener("pointercancel", () => { state.drag = null; $("graphSvg").classList.remove("dragging"); });
  $("graphCanvas").addEventListener("keydown", (e) => { if (e.target !== $("graphCanvas")) return; if (["+", "="].includes(e.key)) { e.preventDefault(); zoom(1.25); } else if (e.key === "-") { e.preventDefault(); zoom(.8); } else if (e.key === "0") fitGraph(); else if (e.key === "Escape") clearSelection(); else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) { e.preventDefault(); state.tx += e.key === "ArrowLeft" ? 30 : e.key === "ArrowRight" ? -30 : 0; state.ty += e.key === "ArrowUp" ? 30 : e.key === "ArrowDown" ? -30 : 0; transform(); } });
  new ResizeObserver(() => fitGraph()).observe($("graphCanvas"));
  $("instanceView").addEventListener("click", () => switchView("instances"));
  $("conceptView").addEventListener("click", () => switchView("concepts"));
  $("reviewView").addEventListener("click", () => switchView("review"));
  $("conceptSearch").addEventListener("input", renderConcepts); $("conceptType").addEventListener("change", renderConcepts);
  $("reviewCategory").addEventListener("change", renderReviewQueue);
  $("pathSelect").addEventListener("change", () => choosePath($("pathSelect").value));
  $("pathDetails").addEventListener("click", () => state.path && renderPathInspector(state.path));
  $("reviewOriginFilter").addEventListener("change",applyFilters);
  $("hideRejected").addEventListener("change",applyFilters);
  $("reloadReviews").addEventListener("click",loadGraph);
  loadGraph();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeMatdreamsChart, { once: true });
else initializeMatdreamsChart();
