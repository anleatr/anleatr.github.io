const { editorLivePreviewField } = require("obsidian");
const { StateEffect } = require("@codemirror/state");
const { layer, RectangleMarker } = require("@codemirror/view");

const highlight = ".cm-highlight, .cm-formatting-highlight, .texspace-math-highlight, .cm-highlight-color-widget";
const inlineMath = ".math > mjx-container:not([display=true])";
const atomic = "[contenteditable=false], img, svg, canvas, video, input, br";
const remeasure = StateEffect.define();
const watchers = new WeakMap();

// CSSOM supplies one rectangle per wrapped or bidirectional text fragment.
// Hit-test at the same horizontal edge to obtain the visual row from the
// editor. Different font ascents and formula baselines then share a row.
function lineBands(view, line, origin) {
  const doc = line.ownerDocument;
  const range = doc.createRange();
  const rows = new Map();
  const rowAtY = new Map();
  const edge = line.getBoundingClientRect().left;
  const pixelRatio = doc.defaultView.devicePixelRatio;
  function record(rect, ink) {
    if (!rect.width || !rect.height) return;
    const y = (rect.top + rect.bottom) / 2;
    if (!rowAtY.has(y)) rowAtY.set(y, view.posAtCoords({ x: edge, y }, false));
    const key = rowAtY.get(y);
    if (!rows.has(key)) rows.set(key, { top: Infinity, bottom: -Infinity, runs: [] });
    const row = rows.get(key);
    row.top = Math.min(row.top, rect.top);
    row.bottom = Math.max(row.bottom, rect.bottom);
    if (ink) row.runs.push({ left: rect.left, right: rect.right, ink });
  }
  function measure(node, ink) {
    if (node.nodeType === 3) {
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) record(rect, ink);
      return;
    }
    if (node.nodeType !== 1 || node.classList.contains("cm-widgetBuffer")) return;
    if (node.matches(highlight)) {
      const color = Array.from(node.classList).find(c => c.startsWith("cm-highlight-") && c !== "cm-highlight-color-widget");
      ink = color?.slice("cm-highlight-".length) || node.dataset.highlight || "default";
    }
    if (node.matches(".texspace-math-highlight:has(> .math)")) {
      for (const rect of node.getClientRects()) record(rect, ink);
      return;
    }
    if (node.matches(atomic)) {
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const math = node.querySelector(inlineMath);
      if (math && !ink) {
        // Unmarked math can soft-wrap inside the widget. Hit-test each actual
        // typeset atom on its own visual line. MathJax's inline font strut
        // can exceed the line even when the glyphs themselves fit.
        for (const atom of math.querySelectorAll(":scope > svg, :scope > mjx-math > :not(mjx-break)")) {
          for (const box of atom.getClientRects()) record(box, null);
        }
      } else {
        for (const box of node.getClientRects()) record(box, ink);
      }
      return;
    }
    for (const child of node.childNodes) measure(child, ink);
  }
  measure(line, null);
  const markers = [];
  for (const { runs, top, bottom } of rows.values()) {
    // Bidi fragments can arrive in a different order from their screen order.
    runs.sort((a, b) => a.left - b.left);
    const joined = [];
    for (const run of runs) {
      const last = joined.at(-1);
      if (last && last.ink === run.ink && Math.round(run.left * pixelRatio) <= Math.round(last.right * pixelRatio)) {
        last.right = Math.max(last.right, run.right);
      } else {
        joined.push(run);
      }
    }
    for (const { left, right, ink } of joined) {
      markers.push(new RectangleMarker("texspace-band texspace-band-" + ink,
        left - origin.left, top - origin.top, right - left, bottom - top));
    }
  }
  return markers;
}

exports.highlightBands = layer({
  above: false,
  class: "texspace-highlight-layer",
  update: update => update.docChanged || update.selectionSet || update.viewportChanged ||
    update.transactions.some(tr => tr.effects.some(e => e.is(remeasure))),
  mount(dom, view) {
    const win = dom.ownerDocument.defaultView;
    let frame = null;
    const schedule = () => {
      if (frame !== null) return;
      frame = win.requestAnimationFrame(() => {
        frame = null;
        view.dispatch({ effects: remeasure.of(null) });
      });
    };
    // MathJax finishes typesetting inside an existing CodeMirror widget. This
    // can change the formula width or baseline without changing the document.
    const observer = new win.MutationObserver(records => {
      if (records.some(r => r.target.parentElement?.closest(".math") || r.target.matches?.(".math"))) schedule();
    });
    observer.observe(view.contentDOM, { subtree: true, childList: true, attributes: true, characterData: true });
    const resize = new win.ResizeObserver(schedule);
    const observed = new Set();
    const onScroll = () => { if (observed.size) schedule(); };
    dom.ownerDocument.fonts.addEventListener("loadingdone", schedule);
    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    watchers.set(dom, {
      sync(lines) {
        for (const line of observed) {
          if (!lines.has(line)) {
            resize.unobserve(line);
            observed.delete(line);
          }
        }
        for (const line of lines) {
          if (!observed.has(line)) {
            resize.observe(line);
            observed.add(line);
          }
        }
      },
      destroy() {
        observer.disconnect();
        resize.disconnect();
        dom.ownerDocument.fonts.removeEventListener("loadingdone", schedule);
        view.scrollDOM.removeEventListener("scroll", onScroll);
        win.cancelAnimationFrame(frame);
      },
    });
  },
  destroy(dom) { watchers.get(dom).destroy(); },
  markers(view) {
    const dom = view.scrollDOM.querySelector(":scope > .texspace-highlight-layer");
    const mixed = new Set();
    if (view.state.field(editorLivePreviewField, false)) {
      for (const line of view.contentDOM.querySelectorAll(":scope > .cm-line")) {
        if (line.querySelector(inlineMath) && line.querySelector(highlight)) mixed.add(line);
      }
    }
    watchers.get(dom).sync(mixed);
    const origin = dom.getBoundingClientRect();
    const bands = [];
    for (const line of mixed) bands.push(...lineBands(view, line, origin));
    return bands;
  },
});
