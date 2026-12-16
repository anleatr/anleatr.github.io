// @ts-check

import { rehypeHeadingIds } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { toHtml } from 'hast-util-to-html';
import remarkMath from 'remark-math';
import { remarkMark } from 'remark-mark-highlight';
import rehypeKatex from 'rehype-katex';
import { SKIP, visit } from 'unist-util-visit';

// Obsidian also treats $$…$$ on a single line as display math.
/** @type {import('@astrojs/markdown-remark').RemarkPlugin} */
const remarkObsidianMath = () => (tree, file) => {
	const source = String(file);
	visit(tree, 'inlineMath', (node) => {
		if (node.position && source.startsWith('$$', node.position.start.offset)) {
			node.data = { ...node.data, hProperties: { className: ['language-math', 'math-display'] } };
		}
	});
};

// Keep Astro's existing anchors. In the TOC each formula is a single KaTeX
// subtree, so its MathML, TeX annotation and visible glyphs aren't read as text.
/** @type {import('@astrojs/markdown-remark').RehypePlugin} */
const rehypeMathHeadings = () => (tree, file) => {
	const headings = new Map(file.data.astro?.headings?.map((heading) => [heading.slug, heading]));
	visit(tree, 'element', (node) => {
		const heading = typeof node.properties.id === 'string' && headings.get(node.properties.id);
		if (!heading) return;
		/** @type {(import('hast').Text | import('hast').Element)[]} */
		const label = [];
		visit(node, (child) => {
			if (child.type === 'text') label.push(child);
			const classes = child.type === 'element' && child.properties.className;
			if (child.type === 'element' && Array.isArray(classes) && classes.includes('katex')) {
				label.push(child);
				return SKIP;
			}
		});
		if (label.some((part) => part.type === 'element')) {
			Object.assign(heading, { mathHtml: toHtml(label) });
		}
		return SKIP;
	});
};

/** @type {import('unified').Plugin<[], import('hast').Root>} */
const rehypeImageWidth = () => (tree) => {
	visit(tree, 'element', ({ tagName, properties }) => {
		if (tagName !== 'img' || typeof properties.alt !== 'string' || properties.width != null || properties.style != null) return;
		if (/^(?:https?:)?\/\/img\.shields\.io\//i.test(String(properties.src))) return;
		// Obsidian stores the requested width as either "420" or "description|420".
		const size = /^(?:(.*)\|)?([1-9]\d*)$/.exec(properties.alt);
		if (!size) return;
		properties.alt = (size[1] ?? '').trim();
		properties.width = Number(size[2]);
	});
};

const highlightColors = new Map([
	['🔴', 'red'], ['🟥', 'red'],
	['🟠', 'orange'], ['🟧', 'orange'],
	['🟡', 'yellow'], ['🟨', 'yellow'],
	['🟢', 'green'], ['🟩', 'green'],
	['🔵', 'blue'], ['🟦', 'blue'],
	['🟣', 'purple'], ['🟪', 'purple'],
]);

/** @type {import('unified').Plugin<[], import('hast').Root>} */
const rehypeHighlightColor = () => (tree) => {
	visit(tree, 'element', (node) => {
		const first = node.children[0];
		if (node.tagName !== 'mark' || first?.type !== 'text') return;
		const [marker] = first.value;
		const color = highlightColors.get(marker);
		if (!color) return;
		node.properties.dataHighlight = color;
		first.value = first.value.slice(marker.length);
	});
};

// https://astro.build/config
export default defineConfig({
	site: 'https://anleatr.github.io',
	prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
	markdown: {
		remarkPlugins: [remarkMath, remarkObsidianMath, remarkMark],
		rehypePlugins: [rehypeImageWidth, rehypeHighlightColor, rehypeKatex, rehypeHeadingIds, rehypeMathHeadings],
	},
	integrations: [mdx(), sitemap()],
});
