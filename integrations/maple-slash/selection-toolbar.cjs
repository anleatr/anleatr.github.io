const { setIcon } = require("obsidian");
const { syntaxTree } = require("@codemirror/language");
const { EditorSelection } = require("@codemirror/state");
const { ViewPlugin } = require("@codemirror/view");

const colorKey = "maple-slash:highlight-color";
const colors = { red: "红色", orange: "橙色", yellow: "黄色", green: "绿色", blue: "蓝色", purple: "紫色" };

function isProseSelection(state) {
  const range = state.selection.main;
  if (state.readOnly || range.empty || state.selection.ranges.length !== 1) return false;
  let prose = true;
  syntaxTree(state).iterate({
    from: range.from, to: range.to,
    enter(node) {
      if (!prose) return false;
      if (node.to > range.from && node.from < range.to &&
          /frontmatter|codeblock|fencedcode|(?:^|_)hmd-table|^table$/i.test(node.name)) prose = false;
    },
  });
  return prose;
}

// Markdown has no underline delimiter. Use one <u> per selected line so
// that paragraph breaks survive publication. Apply all changes as one undo step.
function toggleUnderline(view) {
  const { state } = view;
  const { doc } = state;
  const { from, to, anchor, head } = state.selection.main;
  const spans = [];
  for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
    const line = doc.line(n);
    let start = Math.max(line.from, from), end = Math.min(line.to, to);
    if (start === end) continue;
    const text = doc.sliceString(start, end);
    if (text.startsWith("<u>") && text.endsWith("</u>") && text.length >= 7) {
      start += 3;
      end -= 4;
    }
    const wrapped = start >= line.from + 3 && end + 4 <= line.to &&
      doc.sliceString(start - 3, start) === "<u>" && doc.sliceString(end, end + 4) === "</u>";
    spans.push({ start, end, wrapped });
  }
  if (!spans.length) return;
  const remove = spans.every(span => span.wrapped);
  const edits = [];
  for (const { start, end, wrapped } of spans) {
    if (remove) edits.push({ from: start - 3, to: start }, { from: end, to: end + 4 });
    else if (!wrapped) edits.push({ from: start, insert: "<u>" }, { from: end, insert: "</u>" });
  }
  const changes = state.changes(edits);
  const a = changes.mapPos(from, 1), b = changes.mapPos(to, -1);
  view.dispatch({ changes, selection: EditorSelection.single(anchor <= head ? a : b, anchor <= head ? b : a), userEvent: "input.format" });
}

class SelectionToolbar {
  constructor(view, app) {
    this.view = view;
    this.app = app;
    this.doc = view.dom.ownerDocument;
    this.win = this.doc.defaultView;
    this.events = new this.win.AbortController();
    const signal = this.events.signal;
    this.schedule = () => {
      if (this.frame == null) this.frame = this.win.requestAnimationFrame(() => {
        this.frame = null;
        this.position();
      });
    };
    this.doc.addEventListener("pointerdown", event => {
      if (this.bar?.contains(event.target)) return;
      this.dragging = view.contentDOM.contains(event.target);
      this.dismissed = true;
      this.hide();
    }, { capture: true, signal });
    const endDrag = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.dismissed = false;
      this.schedule();
    };
    this.doc.addEventListener("pointerup", endDrag, { capture: true, signal });
    this.doc.addEventListener("pointercancel", endDrag, { capture: true, signal });
    this.doc.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !this.bar || this.bar.hidden) return;
      this.dismissed = true;
      if (this.bar.contains(this.doc.activeElement)) view.focus();
      this.hide();
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true, signal });
    this.doc.addEventListener("scroll", this.schedule, { capture: true, passive: true, signal });
    this.doc.addEventListener("focusin", this.schedule, { signal });
    this.win.addEventListener("resize", this.schedule, { signal });
  }

  update(update) {
    if (update.selectionSet || update.docChanged) {
      this.dismissed = false;
      this.eligible = undefined;
    }
    if (update.selectionSet || update.docChanged || update.geometryChanged || update.focusChanged || update.viewportChanged) this.schedule();
  }

  hide() {
    if (!this.bar) return;
    this.bar.hidden = true;
    this.openPalette(false);
  }

  openPalette(open) {
    this.palette.hidden = !open;
    this.arrow.setAttribute("aria-expanded", String(open));
  }

  build() {
    const { doc, view, app } = this;
    this.bar = doc.createElement("div");
    this.bar.className = "maple-selection-toolbar";
    this.bar.setAttribute("role", "toolbar");
    this.bar.setAttribute("aria-label", "选中文字的格式");
    this.bar.hidden = true;
    // A mouse click should keep the editor's text selection and undo history.
    this.bar.addEventListener("mousedown", event => event.preventDefault());
    const group = () => this.bar.createDiv({ cls: "maple-format-group" });
    const button = (parent, label, icon, action) => {
      const el = parent.createEl("button", { attr: { type: "button", "aria-label": label, title: label } });
      if (icon) setIcon(el, icon);
      el.addEventListener("click", () => {
        if (app.workspace.activeEditor?.editor?.cm !== view || view.state.selection.main.empty) return;
        view.focus();
        action();
        this.schedule();
      });
      return el;
    };
    const command = id => app.commands.executeCommandById("editor:" + id);
    const style = group();
    for (const [name, icon, id] of [
      ["加粗", "bold", "toggle-bold"], ["斜体", "italic", "toggle-italics"],
      ["下划线", "underline", null], ["删除线", "strikethrough", "toggle-strikethrough"],
    ]) button(style, name, icon, () => id ? command(id) : toggleUnderline(view));
    const insert = group();
    button(insert, "行内代码", "code-2", () => command("toggle-code"));
    button(insert, "插入链接", "link", () => command("insert-link"));
    const ink = group();
    const applyColor = color => {
      app.saveLocalStorage(colorKey, color);
      this.updateInk(color);
      command("toggle-highlight-" + color);
      this.openPalette(false);
    };
    this.pen = button(ink, "高亮", "highlighter", () => applyColor(this.color));
    this.pen.classList.add("maple-format-pen");
    this.arrow = button(ink, "选择高亮颜色", "chevron-down", () => this.openPalette(this.palette.hidden));
    this.arrow.classList.add("maple-format-arrow");
    this.palette = this.bar.createDiv({ cls: "maple-format-palette", attr: { role: "group", "aria-label": "高亮颜色" } });
    for (const [color, label] of Object.entries(colors)) {
      const swatch = button(this.palette, label, null, () => applyColor(color));
      swatch.className = "maple-format-swatch";
      swatch.dataset.color = color;
      swatch.style.setProperty("--maple-ink", "var(--color-" + color + ")");
    }
    this.clear = button(this.palette, "清除高亮", "eraser", () => {
      if (app.workspace.activeEditor.editor.isSelectionHighlighted()) command("toggle-highlight");
      this.openPalette(false);
    });
    this.openPalette(false);
    doc.body.appendChild(this.bar);
  }

  updateInk(color) {
    this.color = color;
    this.pen.style.setProperty("--maple-ink", "var(--color-" + color + ")");
    this.pen.title = this.pen.ariaLabel = "高亮（" + colors[color] + "）";
    for (const el of this.palette.querySelectorAll("[data-color]"))
      el.setAttribute("aria-pressed", String(el.dataset.color === color));
  }

  position() {
    const { view, win, app } = this;
    const editor = app.workspace.activeEditor?.editor;
    if (this.dragging || this.dismissed || editor?.cm !== view || editor.inTableCell ||
        !(view.hasFocus || this.bar?.contains(this.doc.activeElement)) ||
        !(this.eligible ??= isProseSelection(view.state))) {
      this.hide();
      return;
    }
    const { from, to } = view.state.selection.main;
    const scroller = view.scrollDOM.getBoundingClientRect();
    const top = Math.max(0, scroller.top), bottom = Math.min(win.innerHeight, scroller.bottom);
    const start = view.coordsAtPos(from, 1), end = view.coordsAtPos(to, -1);
    if ((!start && !end) || (end && end.bottom < top) || (start && start.top > bottom)) return this.hide();
    if (!this.bar) this.build();
    const color = app.loadLocalStorage(colorKey) || "yellow";
    if (color !== this.color) this.updateInk(color);
    if (!this.palette.hidden) this.clear.disabled = !editor.isSelectionHighlighted();
    this.bar.hidden = false;
    const box = this.bar.getBoundingClientRect();
    const anchor = start && start.bottom >= top ? start : end;
    if (!anchor) return this.hide();
    const sameLine = start && end && Math.abs(start.top - end.top) < 2;
    const center = sameLine ? (start.left + end.right) / 2 : anchor.left;
    const x = Math.max(4, Math.min(center - box.width / 2, win.innerWidth - box.width - 4));
    const y = anchor.top - box.height - 6;
    const below = y < top;
    this.bar.style.left = x + "px";
    const barTop = Math.max(top, Math.min(below ? anchor.bottom + 6 : y, bottom - box.height));
    this.bar.style.top = barTop + "px";
    if (!this.palette.hidden) {
      const needed = this.palette.offsetHeight + 5;
      const aboveFits = barTop - top >= needed;
      const belowFits = bottom - barTop - box.height >= needed;
      this.palette.classList.toggle("maple-palette-above", aboveFits && (!below || !belowFits));
    }
  }

  destroy() {
    this.events.abort();
    if (this.frame != null) this.win.cancelAnimationFrame(this.frame);
    this.bar?.remove();
  }
}

exports.selectionToolbar = app => ViewPlugin.define(view => new SelectionToolbar(view, app));
