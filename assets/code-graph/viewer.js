"use strict";

const canvas = document.querySelector("#graph");
const context = canvas.getContext("2d");
const summary = document.querySelector("#summary");
const details = document.querySelector("#details");
const initialDetails = details.textContent;
const colors = ["#bdf27a", "#69d7c4", "#92adf5", "#f0ba75", "#e997b4", "#b9a1ec", "#a7cb94"];
const publicGraphs = new Map([
  ["multimodal-doc-rag", "multimodal-doc-rag.json"],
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

function render() {
  renderPending = false;
  if (!width || !height) return;
  context.clearRect(0, 0, width, height);

  const yawSin = Math.sin(view.yaw);
  const yawCos = Math.cos(view.yaw);
  const pitchSin = Math.sin(view.pitch);
  const pitchCos = Math.cos(view.pitch);
  const scale = Math.min(width, height) * 0.43 * view.zoom;

  projected = nodes.map(({ position: [x, y, z] }) => {
    const rotatedX = x * yawCos - z * yawSin;
    const rotatedZ = x * yawSin + z * yawCos;
    const upwards = y * pitchCos - rotatedZ * pitchSin;
    const depth = y * pitchSin + rotatedZ * pitchCos;
    const perspective = 3.2 / (3.2 - depth);
    return {
      x: width / 2 + view.x + rotatedX * scale * perspective,
      y: height / 2 + view.y - upwards * scale * perspective,
      depth,
      radius: 3.1 * perspective * Math.sqrt(view.zoom),
    };
  });

  function traceEdges(inferred, focused) {
    context.beginPath();
    for (const [source, target, isInferred] of edges) {
      if (focused ? source !== selected && target !== selected : isInferred !== inferred) continue;
      context.moveTo(projected[source].x, projected[source].y);
      context.lineTo(projected[target].x, projected[target].y);
    }
    context.strokeStyle = focused ? "#d7ef8cbb" : inferred ? "#78998920" : "#91b5a330";
    context.lineWidth = focused ? 1.25 : 0.8;
    context.stroke();
  }

  traceEdges(false, false);
  traceEdges(true, false);
  if (selected !== -1) traceEdges(false, true);

  const layerOrder = projected.map((_, i) => i)
    .sort((a, b) => projected[a].depth - projected[b].depth);
  for (const i of layerOrder) {
    const node = projected[i];
    const group = nodes[i].group;
    context.beginPath();
    context.arc(node.x, node.y, i === selected ? node.radius + 3 : node.radius, 0, Math.PI * 2);
    context.fillStyle = i === selected ? "#f5ffdc" : colors[(group ?? 0) % colors.length] ?? colors[0];
    context.globalAlpha = selected === -1 || i === selected || neighbors[selected].has(i) ? 0.92 : 0.32;
    context.fill();
  }
  context.globalAlpha = 1;
}

function scheduleRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(render);
}

function selectNode(index, center = false) {
  selected = index;
  if (index === -1) {
    details.textContent = initialDetails;
  } else {
    const node = nodes[index];
    const file = node.file ? " · " + node.file : "";
    const count = neighbors[index].size;
    details.textContent = node.label + file + " · " + count + " connection" + (count === 1 ? "" : "s");
    if (center && projected[index]) {
      view.x += width / 2 - projected[index].x;
      view.y += height / 2 - projected[index].y;
    }
  }
  scheduleRender();
}

function pickNode(x, y) {
  let found = -1;
  let bestDistance = 12;
  for (const [index, node] of projected.entries()) {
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
  if (!previous) return;
  const next = position(event);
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
document.querySelector("#find").addEventListener("submit", (event) => {
  event.preventDefault();
  const query = search.value.trim().toLowerCase();
  if (!query) return;
  const exact = nodes.findIndex(({ label }) => label.toLowerCase() === query);
  const index = exact === -1
    ? nodes.findIndex(({ label, file }) => label.toLowerCase().includes(query) || file?.toLowerCase().includes(query))
    : exact;
  selectNode(index, true);
  if (index === -1) details.textContent = "No matching nodes.";
});

async function boot() {
  if (!context) {
    summary.textContent = "The browser could not start the graph canvas.";
    return;
  }
  const embedded = document.querySelector("#graph-data");
  const project = new URLSearchParams(location.search).get("project");
  let graph;
  try {
    if (embedded) {
      graph = JSON.parse(embedded.textContent);
      document.querySelector("#portfolio").hidden = true;
    } else {
      if (!publicGraphs.has(project)) throw new Error("Unknown project");
      if (project === "multimodal-doc-rag") {
        const flat = document.querySelector("#flat");
        flat.href = "multimodal-doc-rag.html";
        flat.hidden = false;
      }
      const response = await fetch(publicGraphs.get(project));
      if (!response.ok) throw new Error("Graph request failed");
      graph = await response.json();
    }
    nodes = graph.nodes;
    edges = graph.edges;
    neighbors = nodes.map(() => new Set());
    for (const [source, target] of edges) {
      neighbors[source].add(target);
      neighbors[target].add(source);
    }
  } catch {
    summary.textContent = "This code graph could not be loaded.";
    return;
  }
  document.title = graph.title + " · 3D code graph";
  document.querySelector("#title").textContent = graph.title;
  const revision = graph.commit ? " · Snapshot " + graph.commit.slice(0, 7) : "";
  summary.textContent = nodes.length + " nodes · " + edges.length + " connections" + revision;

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
