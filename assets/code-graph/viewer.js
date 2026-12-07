"use strict";

const canvas = document.querySelector("#graph");
const context = canvas.getContext("2d");
const summary = document.querySelector("#summary");
const details = document.querySelector("#details");
const initialDetails = details.textContent;
const palette = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc949",
  "#af7aa1", "#ff9da7", "#9c755f", "#bab0ac"];
const connections = document.querySelector("#connections");
const legend = document.querySelector("#legend");
const toggleAll = document.querySelector("#toggle-all");
const groups = new Map();
const hiddenGroups = new Set();
const themeQuery = window.matchMedia("(prefers-color-scheme: light)");
const themeButtons = document.querySelectorAll("[data-theme-choice]");
let themePreference = "dark";
let labelColor = "#fff";
const publicGraphs = new Map([
  ["multimodal-doc-rag", "multimodal-doc-rag.json?v=3"],
  ["agent-orchestration", "agent-orchestration.json"],
]);
const pointers = new Map();
const initialView = { yaw: 0.27, pitch: 0.23, zoom: 1, x: 0, y: 0 };
const view = { ...initialView };

let nodes = [];
let edges = [];
let neighbors = [];
let projected = [];
let selected = -1;
let hovered = -1;
let frame = null;
let edgePaths = [];
let width = 0;
let height = 0;
let renderPending = false;
let dragDistance = 0;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function orbit(dx, dy) {
  view.yaw += dx;
  view.pitch = clamp(view.pitch + dy, -1.55, 1.55);
}

function visible(index) {
  return !hiddenGroups.has(nodes[index].group);
}

function render() {
  renderPending = false;
  if (!width || !height) return;
  context.clearRect(0, 0, width, height);

  const yawSin = Math.sin(view.yaw);
  const yawCos = Math.cos(view.yaw);
  const pitchSin = Math.sin(view.pitch);
  const pitchCos = Math.cos(view.pitch);
  const fitScale = frame
    ? Math.min(width / frame[0], height / frame[1])
    : Math.min(width, height) * 0.44;
  const scale = fitScale * view.zoom;

  projected = nodes.map(({ position: [x, y, z], radius }, index) => {
    const rotatedX = x * yawCos - z * yawSin;
    const rotatedZ = x * yawSin + z * yawCos;
    const upwards = y * pitchCos - rotatedZ * pitchSin;
    const depth = y * pitchSin + rotatedZ * pitchCos;
    const nodeSize = radius ?? (0.004 + Math.min(Math.sqrt(neighbors[index].size), 9) * 0.001);
    return {
      x: width / 2 + view.x + rotatedX * scale,
      y: height / 2 + view.y - upwards * scale,
      depth,
      radius: Math.max(0.85, nodeSize * fitScale * Math.sqrt(view.zoom)),
    };
  });

  function traceEdge(source, target) {
    const from = projected[source];
    const to = projected[target];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    context.moveTo(from.x, from.y);
    context.quadraticCurveTo(from.x + dx / 2 - dy * 0.06, from.y + dy / 2 + dx * 0.06, to.x, to.y);
  }

  for (const path of edgePaths) {
    context.beginPath();
    for (const [source, target] of path.edges) {
      if (visible(source) && visible(target)) traceEdge(source, target);
    }
    context.strokeStyle = path.color;
    context.globalAlpha = selected === -1 ? (path.inferred ? 0.29 : 0.52) : 0.13;
    context.lineWidth = path.inferred ? 0.36 : 0.49;
    context.stroke();
  }

  if (selected !== -1) {
    context.beginPath();
    for (const target of neighbors[selected]) {
      if (visible(target)) traceEdge(selected, target);
    }
    context.strokeStyle = nodes[selected].color;
    context.globalAlpha = 0.95;
    context.lineWidth = 1.1;
    context.stroke();
  }

  const layers = projected.map((_, i) => i).sort((a, b) => projected[a].depth - projected[b].depth);
  for (const index of layers) {
    if (!visible(index)) continue;
    const node = projected[index];
    context.beginPath();
    context.arc(node.x, node.y, index === selected ? node.radius + 2 : node.radius, 0, Math.PI * 2);
    context.fillStyle = nodes[index].color;
    context.globalAlpha = selected === -1 || index === selected || neighbors[selected].has(index) ? 1 : 0.4;
    context.fill();
    if (index === selected) {
      context.strokeStyle = labelColor;
      context.lineWidth = 1;
      context.stroke();
    }
  }
  context.globalAlpha = 1;

  const labeled = hovered !== -1 ? hovered : selected;
  if (labeled !== -1 && visible(labeled)) {
    const node = projected[labeled];
    context.font = "12px system-ui, sans-serif";
    context.lineWidth = 3;
    context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--bg");
    context.fillStyle = labelColor;
    const label = nodes[labeled].label;
    const labelWidth = context.measureText(label).width;
    const x = clamp(node.x - labelWidth / 2, 5, Math.max(5, width - labelWidth - 5));
    const y = clamp(node.y - node.radius - 6, 16, height - 4);
    context.strokeText(label, x, y);
    context.fillText(label, x, y);
  }
}

function scheduleRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(render);
}

function nodeButton(index) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = nodes[index].label;
  button.title = nodes[index].file ?? nodes[index].label;
  button.addEventListener("click", () => focusNode(index));
  return button;
}

function selectNode(index, center = false) {
  selected = index;
  details.toggleAttribute("data-empty", index === -1);
  connections.replaceChildren();
  if (index === -1) {
    details.textContent = initialDetails;
  } else {
    const node = nodes[index];
    const name = document.createElement("strong");
    name.textContent = node.label;
    const source = document.createElement("div");
    source.textContent = node.file ?? "";
    const group = document.createElement("div");
    group.textContent = node.groupName;
    details.replaceChildren(name, source, group);
    connections.append(...[...neighbors[index]].filter(visible).map(nodeButton));
    if (center && projected[index]) {
      const nextZoom = Math.max(view.zoom, 1.7);
      const ratio = nextZoom / view.zoom;
      view.x = (width / 2 + view.x - projected[index].x) * ratio;
      view.y = (height / 2 + view.y - projected[index].y) * ratio;
      view.zoom = nextZoom;
    }
  }
  scheduleRender();
}

function pickNode(x, y) {
  let found = -1;
  let bestDistance = 12;
  for (const [index, node] of projected.entries()) {
    if (!visible(index)) continue;
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance < bestDistance || (distance === bestDistance && found !== -1 && node.depth > projected[found].depth)) {
      bestDistance = distance;
      found = index;
    }
  }
  return found;
}

function position(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function zoom(factor) {
  view.zoom = clamp(view.zoom * factor, 0.35, 5);
  scheduleRender();
}

canvas.addEventListener("pointerdown", (event) => {
  dragDistance = pointers.size === 0 ? 0 : 4;
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, position(event));
});
canvas.addEventListener("pointermove", (event) => {
  const previous = pointers.get(event.pointerId);
  const next = position(event);
  if (!previous) {
    const index = pickNode(next.x, next.y);
    if (index !== hovered) {
      hovered = index;
      scheduleRender();
    }
    return;
  }
  hovered = -1;
  const dx = next.x - previous.x;
  const dy = next.y - previous.y;
  pointers.set(event.pointerId, next);
  dragDistance += Math.hypot(dx, dy);
  if (dragDistance < 4) return;
  if (pointers.size > 1) {
    const other = Array.from(pointers.entries()).find(([id]) => id !== event.pointerId)[1];
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    if (before > 0 && after > 0) zoom(after / before);
    view.x += dx / 2;
    view.y += dy / 2;
  } else if (event.shiftKey || (event.buttons & 2)) {
    view.x += dx;
    view.y += dy;
  } else {
    orbit(dx * 0.009, dy * 0.009);
  }
  scheduleRender();
});
canvas.addEventListener("pointerup", (event) => {
  if (dragDistance < 4 && event.button === 0) {
    const { x, y } = position(event);
    selectNode(pickNode(x, y));
  }
  pointers.delete(event.pointerId);
});
for (const type of ["pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, (event) => pointers.delete(event.pointerId));
}
canvas.addEventListener("pointerleave", () => {
  hovered = -1;
  scheduleRender();
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const delta = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? height : 1);
  zoom(Math.exp(-clamp(delta, -400, 400) * 0.002));
}, { passive: false });

const keyboardOrbit = new Map([
  ["ArrowLeft", [-0.16, 0]], ["ArrowRight", [0.16, 0]],
  ["ArrowUp", [0, -0.16]], ["ArrowDown", [0, 0.16]],
]);
canvas.addEventListener("keydown", (event) => {
  if (keyboardOrbit.has(event.key)) orbit(...keyboardOrbit.get(event.key));
  else if (event.key === "+" || event.key === "=") zoom(1.15);
  else if (event.key === "-") zoom(1 / 1.15);
  else return;
  event.preventDefault();
  scheduleRender();
});

document.querySelector("#reset").addEventListener("click", () => {
  Object.assign(view, initialView);
  selectNode(-1);
  canvas.focus();
});

const search = document.querySelector("#node-search");
const searchResults = document.querySelector("#search-results");

function matches() {
  const query = search.value.trim().toLowerCase();
  if (!query) return [];
  return nodes.flatMap((node, index) =>
    visible(index) && (node.label.toLowerCase().includes(query) || node.file?.toLowerCase().includes(query))
      ? [index] : [],
  ).sort((a, b) =>
    Number(nodes[b].label.toLowerCase() === query) - Number(nodes[a].label.toLowerCase() === query),
  ).slice(0, 10);
}

function updateSearch() {
  const results = matches();
  searchResults.hidden = !search.value.trim();
  searchResults.replaceChildren(...results.map(nodeButton));
  if (!searchResults.hidden && results.length === 0) searchResults.textContent = "No matching nodes.";
}

function focusNode(index) {
  selectNode(index, true);
  searchResults.hidden = true;
}

search.addEventListener("input", updateSearch);
document.querySelector("#find").addEventListener("submit", (event) => {
  event.preventDefault();
  const [index] = matches();
  if (index !== undefined) focusNode(index);
});

function refreshFilters() {
  for (const [id, group] of groups) group.checkbox.checked = !hiddenGroups.has(id);
  toggleAll.checked = hiddenGroups.size === 0;
  toggleAll.indeterminate = hiddenGroups.size > 0 && hiddenGroups.size < groups.size;
  if (selected !== -1) selectNode(visible(selected) ? selected : -1);
  updateSearch();
  scheduleRender();
}

toggleAll.addEventListener("change", () => {
  hiddenGroups.clear();
  if (!toggleAll.checked) for (const id of groups.keys()) hiddenGroups.add(id);
  refreshFilters();
});

function buildLegend() {
  for (const [id, group] of [...groups].sort((a, b) => b[1].count - a[1].count || a[0] - b[0])) {
    const row = document.createElement("label");
    row.className = "community";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) hiddenGroups.delete(id);
      else hiddenGroups.add(id);
      refreshFilters();
    });
    group.checkbox = checkbox;
    const dot = document.createElement("span");
    dot.className = "community-dot";
    dot.style.backgroundColor = group.color;
    const name = document.createElement("span");
    name.className = "community-name";
    name.textContent = group.name;
    name.title = group.name;
    const count = document.createElement("span");
    count.className = "community-count";
    count.textContent = group.count;
    row.append(checkbox, dot, name, count);
    legend.append(row);
  }
}

function applyTheme() {
  const light = themePreference === "light" || (themePreference === "system" && themeQuery.matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
  labelColor = light ? "#222222" : "#ffffff";
  themeButtons.forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === themePreference)));
  scheduleRender();
}

try {
  const saved = localStorage.getItem("graphify-theme");
  if (["light", "dark", "system"].includes(saved)) themePreference = saved;
} catch {} // Local previews still work with browser storage disabled.
themeButtons.forEach(button => button.addEventListener("click", () => {
  themePreference = button.dataset.themeChoice;
  try { localStorage.setItem("graphify-theme", themePreference); } catch {}
  applyTheme();
}));
themeQuery.addEventListener("change", applyTheme);
applyTheme();

async function boot() {
  if (!context) {
    summary.textContent = "The browser could not start the graph canvas.";
    return;
  }
  const embedded = document.querySelector("#graph-data");
  const project = document.body.dataset.project ??
    new URLSearchParams(location.search).get("project");
  let graph;
  try {
    if (embedded) {
      graph = JSON.parse(embedded.textContent);
      document.querySelector("#portfolio").hidden = true;
    } else {
      if (!publicGraphs.has(project)) throw new Error("Unknown project");
      const response = await fetch(publicGraphs.get(project));
      if (!response.ok) throw new Error("Graph request failed");
      graph = await response.json();
    }
    frame = graph.frame ?? null;
    if (frame) {
      initialView.yaw = 0;
      initialView.pitch = 0;
      Object.assign(view, initialView);
    }
    nodes = graph.nodes.map(node => ({
      ...node,
      color: node.color ?? palette[(node.group ?? 0) % palette.length] ?? palette[0],
      groupName: node.groupName ?? (node.group === null ? "Ungrouped" : "Community " + (node.group + 1)),
    }));
    edges = graph.edges;
    for (const node of nodes) {
      if (!groups.has(node.group)) groups.set(node.group, { name: node.groupName, color: node.color, count: 0 });
      groups.get(node.group).count++;
    }
    neighbors = nodes.map(() => new Set());
    const paths = new Map();
    for (const [source, target, inferred] of edges) {
      neighbors[source].add(target);
      neighbors[target].add(source);
      const color = nodes[source].color;
      const key = color + "|" + inferred;
      if (!paths.has(key)) paths.set(key, { color, inferred, edges: [] });
      paths.get(key).edges.push([source, target]);
    }
    edgePaths = [...paths.values()];
    buildLegend();
  } catch {
    summary.textContent = "This code graph could not be loaded.";
    return;
  }
  document.title = graph.title + " · 3D code graph";
  document.querySelector("#title").textContent = graph.title;
  summary.textContent = nodes.length + " nodes · " + edges.length + " edges · " + groups.size + " communities";
  if (graph.commit) summary.title = "Snapshot " + graph.commit.slice(0, 7);

  new ResizeObserver(() => {
    const size = canvas.getBoundingClientRect();
    width = size.width;
    height = size.height;
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    scheduleRender();
  }).observe(canvas);
}

boot();
