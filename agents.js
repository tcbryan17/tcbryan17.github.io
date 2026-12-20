/* Live public preset runs. API responses are untrusted; render text only. */
(() => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const PRESET = "operators-aligned-revenue";
  const labels = {
    run_started: "Supervisor started the run",
    handoff: "Delegating work",
    review: "Review completed",
    approval: "Human review",
    run_finished: "Run ended",
  };

  window.agentsPanel = (base) => {
    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };
    const panel = make("div", "win win--agents agents");
    const bar = make("div", "win__bar");
    const dots = make("span", "win__dots");
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) dots.append(make("i"));
    bar.append(dots, make("b", "", "SEC filing comparison"), make("span", "sp"), make("span", "mono", "Live"));
    const body = make("div", "agents__body");
    const description = make("p", "agents__description", "Compare DraftKings and Flutter revenue for a shared fiscal year using SEC filings.");
    const start = make("button", "btn btn--primary agents__start", "Start live run");
    start.type = "button";
    const notice = make("p", "note agents__notice", "Reports require human approval. AI-generated figures may contain errors. For demonstration only.");
    const status = make("p", "agents__status", "Ready to start.");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const actions = make("div", "agents__actions");
    const refresh = make("button", "btn btn--secondary btn--sm agents__refresh", "Check run status");
    refresh.type = "button";
    refresh.hidden = true;
    const returnLink = make("a", "agents__return", "Return to this run");
    returnLink.hidden = true;
    actions.append(refresh, returnLink);
    const timeline = make("ol", "agents__timeline");
    timeline.setAttribute("aria-label", "Run progress");
    const result = make("div", "agents__result");
    const metrics = make("p", "note agents__metrics");
    body.append(description, start, notice, status, actions, timeline, metrics, result);
    panel.append(bar, body);

    let runId = null;
    let source = null;
    let timer = null;
    let checking = false;
    let lastSeq = -1;
    let attempts = 0;
    let generation = 0;
    const say = (text) => { status.textContent = text; };
    const stop = () => {
      if (source) source.close();
      source = null;
      clearTimeout(timer);
      timer = null;
    };
    const rememberRun = (id) => {
      runId = id;
      const url = new URL(window.location.href);
      url.searchParams.set("run", id);
      url.hash = "agents";
      returnLink.href = url.href;
      returnLink.hidden = false;
      try { history.replaceState(history.state, "", url.href); } catch (_) {}
    };
    const appendEvent = (event) => {
      if (!event || !Object.prototype.hasOwnProperty.call(labels, event.type)) return;
      if (!Number.isSafeInteger(event.seq) || event.seq <= lastSeq) return;
      lastSeq = event.seq;
      const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
      let text = labels[event.type];
      if (event.type === "handoff" && ["researcher", "analyst", "writer"].includes(payload.worker)) text += `: ${payload.worker}`;
      if (event.type === "review" && payload.verdict === "revise") text = "Review requested a revision";
      else if (event.type === "review" && payload.verdict === "approve") text = "Reviewer accepted the draft";
      if (event.type === "approval" && payload.status !== "requested") return;
      timeline.append(make("li", "agents__event", text));
    };
    const schedule = () => {
      clearTimeout(timer);
      if (++attempts > 12) {
        stop();
        say("Live updates paused. Use Check run status to try again.");
        return;
      }
      timer = setTimeout(() => check(false), source ? 20000 : 5000);
    };
    const check = async (manual) => {
      if (!runId || checking) return;
      checking = true;
      const current = generation;
      if (manual) attempts = 0;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(`${base}/runs/${runId}`, { credentials: "omit", signal: controller.signal, cache: "no-store" });
        if (current !== generation) return;
        if (!response.ok) {
          if (response.status === 404) {
            stop();
            start.disabled = false;
            say("Run unavailable. Check the link or start a new run.");
            return;
          }
          throw new Error("status unavailable");
        }
        const summary = await response.json();
        if (current !== generation) return;
        if (!summary || !["new", "running", "awaiting_approval", "finished", "failed"].includes(summary.status)) throw new Error("invalid status");
        if (Number.isInteger(summary.turns) && Number.isInteger(summary.revisions) &&
            typeof summary.cost_usd === "string" && Number.isFinite(Number(summary.cost_usd))) {
          metrics.textContent = `${summary.turns} model calls · ${summary.revisions} revisions · $${Number(summary.cost_usd).toFixed(4)} recorded cost`;
        }
        if (!timeline.children.length && Array.isArray(summary.workers_run) &&
            ["awaiting_approval", "finished", "failed"].includes(summary.status)) {
          for (const worker of summary.workers_run) {
            if (["researcher", "analyst", "writer"].includes(worker)) {
              timeline.append(make("li", "agents__event", `Delegated to ${worker}`));
            }
          }
        }
        if (summary.status === "finished") {
          stop();
          if (typeof summary.final_report !== "string" || !summary.final_report) {
            say("The run finished, but its approved report is unavailable. Check again later.");
            return;
          }
          result.replaceChildren(window.agentReport(summary.final_report, summary.filings));
          say("Approved report ready.");
          start.disabled = false;
          start.textContent = "Start another run";
        } else if (summary.status === "failed") {
          stop();
          start.disabled = false;
          start.textContent = "Start another run";
          say("The run ended without an approved report.");
        } else if (summary.status === "awaiting_approval") {
          stop();
          say("Waiting for human approval. Save the return link and check back later.");
        } else {
          say("Agents are working. Progress will appear below.");
          if (!source) connect();
          schedule();
        }
      } catch (_) {
        if (current !== generation) return;
        say("Could not check the run. Retrying for a short time; you can also check again manually.");
        schedule();
      } finally { clearTimeout(timeout); checking = false; }
    };
    const connect = () => {
      if (!runId || source || typeof EventSource === "undefined") return;
      try {
        const url = `${base}/runs/${runId}/events${lastSeq >= 0 ? `?after=${lastSeq}` : ""}`;
        const stream = new EventSource(url, { withCredentials: false });
        source = stream;
        Object.keys(labels).forEach((type) => stream.addEventListener(type, (message) => {
          if (source !== stream) return;
          try {
            const event = JSON.parse(message.data);
            appendEvent(event);
            if (type === "approval" || type === "run_finished") check(false);
          } catch (_) { /* Ignore malformed events and rely on the status endpoint. */ }
        }));
        stream.onerror = () => {
          if (source !== stream) return;
          stream.close(); source = null;
          say("Live connection interrupted. Checking the run status.");
          schedule();
        };
      } catch (_) { source = null; }
    };
    refresh.addEventListener("click", () => check(true));
    start.addEventListener("click", async () => {
      if (start.disabled) return;
      start.disabled = true;
      generation++;
      stop();
      attempts = 0;
      lastSeq = -1;
      timeline.replaceChildren();
      result.replaceChildren();
      refresh.hidden = true;
      returnLink.hidden = true;
      metrics.textContent = "";
      runId = null;
      const url = new URL(location.href);
      url.searchParams.delete("run");
      try { history.replaceState(history.state, "", url); } catch (_) {}
      say("Starting the run…");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(`${base}/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task_id: PRESET }),
          credentials: "omit",
          signal: controller.signal,
        });
        if (!response.ok) {
          start.disabled = false;
          if (response.status === 429) {
            say("Run limit or daily budget reached. Watch the recorded run or try again later.");
          } else if (response.status === 503) {
            say("Live runs are unavailable. Watch the recorded run or try again later.");
          } else {
            say("Could not confirm the run. Check before trying again to avoid starting two runs.");
          }
          return;
        }
        const data = await response.json();
        if (!data || typeof data.run_id !== "string" || !UUID.test(data.run_id)) throw new Error("invalid run ID");
        rememberRun(data.run_id);
        refresh.hidden = false;
        say("Run started. Connecting to live progress…");
        connect();
        schedule();
      } catch (_) {
        start.disabled = false;
        say("Could not confirm the run. Retrying may start another run. The recording is still available.");
      } finally { clearTimeout(timeout); }
    });

    const urlId = new URL(window.location.href).searchParams.get("run");
    if (urlId && UUID.test(urlId)) {
      start.disabled = true;
      rememberRun(urlId);
      refresh.hidden = false;
      say("Loading run status…");
      check(false);
    } else if (urlId) {
      say("The run link is invalid. You can start a new run.");
    }
    return panel;
  };
})();
