const { editorLivePreviewField } = require("obsidian");
const { syntaxTree, tokenClassNodeProp } = require("@codemirror/language");
const { Decoration, EditorView, ViewPlugin } = require("@codemirror/view");

function highlightedMath(view) {
  const { state } = view;
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const marks = [];
  let colorClass;
  // A rendered widget can replace an entire gap in visibleRanges. Inspect its
  // source in the viewport, even though CodeMirror isn't drawing that source.
  syntaxTree(state).iterate({ ...view.viewport, enter(node) {
    const token = node.type.prop(tokenClassNodeProp);
    if (!token) return;
    const classes = token.split(" ");
    if (classes.includes("formatting-highlight")) {
      colorClass = classes.find(name => name.startsWith("highlight-")) || "";
    }
    if (!classes.includes("formatting-math-begin") || !classes.includes("highlight") || classes.includes("math-block")) return;

    // Math tokens keep the highlight flag but only the delimiter tells us its
    // color. Find it once when a highlight starts above this viewport.
    if (colorClass === undefined) {
      const cursor = node.node.cursor();
      colorClass = "";
      while (cursor.prev()) {
        const previous = cursor.type.prop(tokenClassNodeProp)?.split(" ");
        if (previous?.includes("formatting-highlight")) {
          colorClass = previous.find(name => name.startsWith("highlight-")) || "";
          break;
        }
      }
    }

    const cursor = node.node.cursor();
    while (cursor.nextSibling()) {
      const next = cursor.type.prop(tokenClassNodeProp)?.split(" ");
      if (!next?.includes("math") || !next.includes("highlight") || next.includes("formatting-math-begin")) break;
      if (next.includes("formatting-math-end")) {
        const cls = colorClass ? "texspace-math-highlight cm-" + colorClass : "texspace-math-highlight";
        // Including the endpoints lets the mark wrap a widget of exactly the same length.
        marks.push(Decoration.mark({ class: cls, inclusive: true }).range(node.from, cursor.to));
        break;
      }
    }
  }});
  return Decoration.set(marks);
}

exports.mathHighlights = ViewPlugin.fromClass(class {
  constructor(view) {
    this.marks = highlightedMath(view);
  }
  update(update) {
    if (update.docChanged || update.viewportChanged ||
        syntaxTree(update.state) !== syntaxTree(update.startState) ||
        update.state.field(editorLivePreviewField, false) !== update.startState.field(editorLivePreviewField, false)) {
      this.marks = highlightedMath(update.view);
    }
  }
}, {
  provide: plugin => EditorView.outerDecorations.of(view => view.plugin(plugin).marks),
});
