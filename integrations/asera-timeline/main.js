const { Plugin, editorLivePreviewField } = require("obsidian");
const { Prec, StateField } = require("@codemirror/state");
const { Decoration, EditorView, WidgetType } = require("@codemirror/view");

// The note contains ordinary HTML. Both Obsidian Reading View and the static
// blog can display it without JavaScript or a separate timeline data file.
const opening = '<div class="asera-timeline" role="region" aria-label="时间轴" tabindex="0"><ol>';
const closing = "</ol></div>";
const fields = { title: "标题", details: "详情", date: "时间" };
const emptyEvent = () => ({ title: "", details: "", date: "" });
const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\n": "&#10;", "{": "&#123;", "}": "&#125;" };

function encode(text) {
  return text.replace(/[&<>\n{}]/g, character => escapes[character]);
}

function serialize(events) {
  const items = events.map(({ title, details, date }) =>
    `<li><div class="at-card"><strong>${encode(title)}</strong><span>${encode(details)}</span></div><span class="at-date">${encode(date)}</span></li>`);
  return opening + items.join("") + closing;
}

function parse(line) {
  if (!line.startsWith(opening) || !line.endsWith(closing)) return null;
  const item = /<li><div class="at-card"><strong>([^<]*)<\/strong><span>([^<]*)<\/span><\/div><span class="at-date">([^<]*)<\/span><\/li>/y;
  const decode = value => value.replace(/&(amp|lt|gt|#10|#123|#125);/g, token =>
    ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#10;": "\n", "&#123;": "{", "&#125;": "}" })[token]);
  const end = line.length - closing.length;
  const events = [];
  item.lastIndex = opening.length;
  while (item.lastIndex < end) {
    const match = item.exec(line);
    if (!match) return null;
    events.push({ title: decode(match[1]), details: decode(match[2]), date: decode(match[3]) });
  }
  return events.length ? events : null;
}

function patchEvents(view, root, edit) {
  const line = view.state.doc.lineAt(view.posAtDOM(root));
  const events = parse(line.text);
  if (!events) return;
  edit(events);
  const after = serialize(events);
  const before = line.text;
  if (before === after) return;
  // Keep unchanged characters in place for editor history and cursor mapping.
  let start = 0, oldEnd = before.length, newEnd = after.length;
  while (start < oldEnd && start < newEnd && before[start] === after[start]) start++;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  view.dispatch({
    changes: { from: line.from + start, to: line.from + oldEnd, insert: after.slice(start, newEnd) },
    userEvent: "input.timeline",
  });
}

function makeField(doc, key) {
  const el = doc.createElement(key === "details" ? "textarea" : "input");
  el.dataset.field = key;
  el.placeholder = "输入" + fields[key];
  el.setAttribute("aria-label", fields[key]);
  if (key === "details") el.rows = 1;
  if (key === "date") el.className = "at-date";
  return el;
}

function makeButton(doc, action, label, symbol) {
  const button = doc.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.textContent = symbol;
  return button;
}

function syncItems(root, events) {
  const doc = root.ownerDocument;
  const list = root.firstElementChild;
  const tail = list.lastElementChild;
  while (list.children.length - 1 > events.length) tail.previousElementSibling.remove();
  events.forEach((event, index) => {
    let item = list.children[index];
    if (item === tail) {
      item = doc.createElement("li");
      const card = doc.createElement("div");
      card.className = "at-card";
      card.append(makeField(doc, "title"), makeField(doc, "details"), makeButton(doc, "remove", "删除此节点", "×"));
      item.append(card, makeField(doc, "date"));
      list.insertBefore(item, tail);
    }
    for (const input of item.querySelectorAll("[data-field]")) {
      const value = event[input.dataset.field];
      if (input.value !== value) input.value = value;
    }
    item.querySelector('[data-action="remove"]').hidden = events.length === 1;
  });
}

class TimelineWidget extends WidgetType {
  constructor(source, events) {
    super();
    this.source = source;
    this.events = events;
  }
  eq(other) { return this.source === other.source; }
  updateDOM(root) {
    syncItems(root, this.events);
    return true;
  }
  toDOM(view) {
    const doc = view.dom.ownerDocument;
    const root = doc.createElement("div");
    root.className = "asera-timeline at-editor";
    root.contentEditable = "false";
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "编辑时间轴");
    const list = doc.createElement("ol");
    const tail = doc.createElement("li");
    tail.className = "at-tail";
    tail.append(makeButton(doc, "add", "添加时间节点", "+"));
    list.append(tail);
    root.append(list);
    syncItems(root, this.events);

    root.addEventListener("input", e => {
      const key = e.target.dataset.field;
      if (!Object.hasOwn(fields, key)) return;
      const index = Array.from(list.children).indexOf(e.target.closest("li"));
      patchEvents(view, root, events => { events[index][key] = e.target.value; });
    });
    root.addEventListener("click", e => {
      const action = e.target.closest("button")?.dataset.action;
      if (!action) return;
      let index = Array.from(list.children).indexOf(e.target.closest("li"));
      patchEvents(view, root, events => {
        if (action === "add") {
          index = events.length;
          events.push(emptyEvent());
        } else {
          events.splice(index, 1);
          index = Math.min(index, events.length - 1);
        }
      });
      list.children[index]?.querySelector('[data-field="title"]')?.focus();
    });
    root.addEventListener("keydown", e => {
      if (e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        const line = view.state.doc.lineAt(view.posAtDOM(root));
        view.dispatch({ selection: { anchor: Math.min(line.to + 1, view.state.doc.length) } });
        view.focus();
      }
    });
    return root;
  }
  ignoreEvent() { return true; }
}

function widgets(state) {
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const ranges = [];
  let pos = 0, fence = "", frontmatter = false;
  for (const line of state.doc.iterLines()) {
    if (!pos && line === "---") frontmatter = true;
    else if (frontmatter) {
      if (/^(---|\.\.\.)\s*$/.test(line)) frontmatter = false;
    } else if (fence) {
      const trimmed = line.trimEnd().replace(/^ {0,3}/, "");
      if (trimmed.startsWith(fence) && [...trimmed].every(c => c === fence[0])) fence = "";
    } else {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (marker) fence = marker[1];
      else if (line.startsWith(opening)) {
        const events = parse(line);
        if (events) ranges.push(Decoration.replace({ block: true, widget: new TimelineWidget(line, events) }).range(pos, pos + line.length));
      }
    }
    pos += line.length + 1;
  }
  return Decoration.set(ranges);
}

const timelineField = StateField.define({
  create: widgets,
  update(value, tr) {
    return tr.docChanged || tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false)
      ? widgets(tr.state) : value;
  },
  provide: field => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
});

module.exports = class AseraTimeline extends Plugin {
  onload() {
    this.registerEditorExtension(Prec.highest(timelineField));
    this.addCommand({
      id: "insert-timeline", name: "插入时间轴",
      editorCallback: editor => {
        const view = editor.cm;
        const at = editor.posToOffset(editor.getCursor("from"));
        const before = view.state.sliceDoc(Math.max(0, at - 2), at);
        const prefix = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
        const source = serialize([emptyEvent(), emptyEvent()]);
        // Insert at the selection start, preserving any selected note text.
        view.dispatch({
          changes: { from: at, insert: prefix + source + "\n\n" },
          selection: { anchor: at + prefix.length + source.length + 2 },
          userEvent: "input.timeline.insert",
          effects: EditorView.scrollIntoView(at + prefix.length),
        });
        view.dom.ownerDocument.defaultView.requestAnimationFrame(() => {
          for (const root of view.dom.querySelectorAll(".at-editor")) {
            if (view.posAtDOM(root) === at + prefix.length) {
              root.querySelector('[data-field="title"]').focus();
              break;
            }
          }
        });
      },
    });
  }
};
