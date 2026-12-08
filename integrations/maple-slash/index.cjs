const { EditorSuggest, normalizePath, setIcon } = require("obsidian");
const { syntaxTree } = require("@codemirror/language");
// TableTune 2.0.1 by DH mini (MIT), vendored from niixyz64-star/table-tune.
const TableTune = require("./vendor/table-tune.cjs");
const AseraTimeline = require("../asera-timeline/main.js");
const { selectionToolbar } = require("./selection-toolbar.cjs");
const { mathHighlights } = require("./math-highlights.cjs");
const { highlightBands } = require("./highlight-bands.cjs");

const actions = [
  { name: "表格", aliases: ["表格", "插入表格", "table"], icon: "table", command: "editor:insert-table" },
  { name: "时间轴", aliases: ["时间轴", "插入时间轴", "timeline"], icon: "milestone", command: "maple-slash:insert-timeline" },
];

class InsertMenu extends EditorSuggest {
  getSuggestions({ query }) {
    return actions.filter(item => item.aliases.some(name => name.includes(query.toLowerCase())));
  }

  onTrigger(cursor, editor) {
    if (editor.somethingSelected()) return null;
    const before = editor.getLine(cursor.line).slice(0, cursor.ch);
    const match = /(?:^|\s)\/([\p{L}]*)$/u.exec(before);
    if (!match) return null;
    const query = match[1];
    const start = { line: cursor.line, ch: cursor.ch - query.length - 1 };
    // A slash in frontmatter or a code example belongs to the note itself.
    const cm = editor.cm;
    const token = syntaxTree(cm.state).resolveInner(editor.posToOffset(start) + 1, -1);
    if (/codeblock|inline-code|frontmatter|hmd-code|CodeText|FencedCode/i.test(token.name)) return null;
    if (!this.getSuggestions({ query }).length) return null;
    return { start, end: cursor, query };
  }

  renderSuggestion(item, el) {
    el.addClass("maple-slash-item");
    setIcon(el.createSpan({ cls: "maple-slash-icon", attr: { "aria-hidden": "true" } }), item.icon);
    el.createSpan({ text: item.name });
  }

  selectSuggestion(item) {
    if (!this.context) return;
    const { editor, start, end, query } = this.context;
    if (editor.getRange(start, end) !== "/" + query) return;
    this.close();
    editor.replaceRange("", start, end);
    editor.setCursor(start);
    editor.focus();
    this.app.commands.executeCommandById(item.command);
  }
}

module.exports = class TexSpace extends TableTune {
  commitColumnWidths(table, path, widths) {
    // The first resize adds a persistent ID to the table's Markdown header.
    // Finish the cell edit before rewriting that header in the outer editor.
    const component = this.activeEditor()?.editorComponent;
    if (component?.tableCell?.table.tableEl === table) component.destroyTableCell();
    return super.commitColumnWidths(table, path, widths);
  }

  async onload() {
    // TableTune's existing layout format is also our storage format. Only
    // import on first use: subsequent edits must win over the archived copy.
    if ((await this.loadData()) == null) {
      const { adapter, configDir } = this.app.vault;
      const previous = normalizePath(configDir + "/plugins/table-tune/data.json");
      if (await adapter.exists(previous)) await this.saveData(JSON.parse(await adapter.read(previous)));
    }
    await super.onload();
    this.addChild(new AseraTimeline(this.app, this.manifest));
    this.registerEditorSuggest(new InsertMenu(this.app));
    this.registerEditorExtension([selectionToolbar(this.app), mathHighlights, highlightBands]);
  }
};
