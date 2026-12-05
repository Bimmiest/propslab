// The comment rules in docs/code-style.md ("Code comments") that a tool can
// check. A local plugin, not a dependency: each rule is a few lines.
import tseslint from 'typescript-eslint';

/** Statements that only code makes. A sentence that happens to parse, or a URL (`https:` is a label), makes none of them. */
const CODE = new Set([
  'VariableDeclaration',
  'FunctionDeclaration',
  'ClassDeclaration',
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'ReturnStatement',
  'IfStatement',
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'ThrowStatement',
  'TryStatement',
]);
const CODE_EXPRESSIONS = new Set(['CallExpression', 'AssignmentExpression', 'AwaitExpression', 'NewExpression']);

/** Whether `text` parses as statements that only code makes. */
function isCode(text) {
  try {
    const { ast } = tseslint.parser.parseForESLint(text, {
      sourceType: 'module',
      ecmaVersion: 'latest',
      ecmaFeatures: { jsx: true },
    });
    return ast.body.some(
      (node) =>
        CODE.has(node.type) || (node.type === 'ExpressionStatement' && CODE_EXPRESSIONS.has(node.expression.type)),
    );
  } catch {
    return false;
  }
}

/** Runs of `//` comments on consecutive lines, each as one block of text. */
function lineCommentRuns(comments) {
  const runs = [];
  for (const comment of comments) {
    if (comment.type !== 'Line') continue;
    const last = runs.at(-1);
    if (last && last.end.loc.end.line === comment.loc.start.line - 1) {
      last.end = comment;
      last.text += `\n${comment.value}`;
    } else {
      runs.push({ start: comment, end: comment, text: comment.value });
    }
  }
  return runs;
}

/**
 * Each block comment, and each run of `//` comments, as one block of text on
 * one line. A block comment loses the `*` at the start of its lines, so a
 * phrase that wraps to the next line is still one phrase.
 */
function commentBlocks(comments) {
  const blocks = lineCommentRuns(comments).map((run) => ({ start: run.start, end: run.end, text: run.text }));
  for (const comment of comments) {
    if (comment.type === 'Block') {
      blocks.push({ start: comment, end: comment, text: comment.value.replace(/^\s*\*/gm, '') });
    }
  }
  return blocks.map((block) => ({ ...block, text: block.text.replace(/\s+/g, ' ') }));
}

/**
 * The forms that tell the history of a change (rule 2). The list is narrow on
 * purpose: "used to" alone also finds "the path used to pick the parser", and
 * "no longer" alone also finds "a key that no longer has a value", and
 * neither tells history.
 */
const HISTORY =
  /\b(?:used to (?:be|sit|have)|sat at|previously|formerly|originally|changed to|before this change|was once)\b/i;

/** An issue as written: `#123`, or `owner/repo#123`. The lookbehinds keep a URL path from reading as an issue. */
const ISSUE = /(?<![\w./:-])[A-Za-z0-9][\w-]*\/[\w.-]+#\d+\b|(?<![\w/])#\d+\b/g;

/** The most lines of text in one comment block, unless it ends with a pointer. See docs/adr/0009-a-comment-block-has-ten-lines-or-ends-with-a-pointer.md. */
const MAX_LINES = 10;

/** A last line that sends the reader to the reason: `See docs/….md`, a section of it, or the same path in a URL. */
const POINTER = /\bSee \S*docs\/\S+\.md(?:#[\w-]+)?\.?$/;

/** Each block comment, and each run of `//` comments, with its lines of text: no bare `//`, `/**`, `*` or `*\/`. */
function commentTextLines(comments) {
  const runs = lineCommentRuns(comments).map((run) => ({ ...run, lines: run.text.split('\n') }));
  const blocks = comments
    .filter((comment) => comment.type === 'Block')
    .map((comment) => ({
      start: comment,
      end: comment,
      lines: comment.value.split('\n').map((line) => line.replace(/^\s*\*/, '')),
    }));
  return [...runs, ...blocks].map((block) => ({
    ...block,
    lines: block.lines.map((line) => line.trim()).filter(Boolean),
  }));
}

/** The issues that `text` cites, as written, with the number of citations of each. */
function issueCitations(text) {
  const counts = new Map();
  for (const [cite] of text.matchAll(ISSUE)) {
    counts.set(cite, (counts.get(cite) ?? 0) + 1);
  }
  return counts;
}

/** @type {import('eslint').ESLint.Plugin} */
export default {
  rules: {
    'todo-has-issue': {
      meta: {
        type: 'suggestion',
        docs: { description: 'A TODO, FIXME or XXX names its issue: TODO(#123).' },
        messages: { noIssue: 'Name the issue: TODO(#123): what is left to do.' },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (/^\s*(?:\*\s*)?(?:TODO|FIXME|XXX)\b(?!\(#\d+\))/m.test(comment.value)) {
                context.report({ loc: comment.loc, messageId: 'noIssue' });
              }
            }
          },
        };
      },
    },
    'no-commented-out-code': {
      meta: {
        type: 'suggestion',
        docs: { description: 'No commented-out code: git keeps the old version.' },
        messages: { code: 'This comment is code. Delete it: git keeps the old version.' },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const run of lineCommentRuns(context.sourceCode.getAllComments())) {
              if (isCode(run.text)) {
                context.report({ loc: { start: run.start.loc.start, end: run.end.loc.end }, messageId: 'code' });
              }
            }
          },
        };
      },
    },
    'no-history': {
      meta: {
        type: 'suggestion',
        docs: { description: 'A comment is for the code as it is now: no history of a change.' },
        messages: {
          history:
            'This comment tells history. Write it for the code as it is now, and link the issue or the ADR for the history.',
        },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const block of commentBlocks(context.sourceCode.getAllComments())) {
              if (HISTORY.test(block.text)) {
                context.report({ loc: { start: block.start.loc.start, end: block.end.loc.end }, messageId: 'history' });
              }
            }
          },
        };
      },
    },
    'issue-cited-once': {
      meta: {
        type: 'suggestion',
        docs: { description: 'A comment block cites each issue once.' },
        messages: { repeated: 'This comment cites {{issue}} {{count}} times. Cite it once.' },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const block of commentBlocks(context.sourceCode.getAllComments())) {
              for (const [issue, count] of issueCitations(block.text)) {
                if (count > 1) {
                  context.report({
                    loc: { start: block.start.loc.start, end: block.end.loc.end },
                    messageId: 'repeated',
                    data: { issue, count: String(count) },
                  });
                }
              }
            }
          },
        };
      },
    },
    'max-lines': {
      meta: {
        type: 'suggestion',
        docs: { description: 'A comment block has at most ten lines of text, or ends with a pointer to docs/.' },
        messages: {
          long: 'This comment has {{count}} lines of text, more than {{max}}. Make it shorter, or move the reason to docs/ or an ADR and end the comment with `See docs/….md`.',
        },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const block of commentTextLines(context.sourceCode.getAllComments())) {
              if (block.lines.length > MAX_LINES && !POINTER.test(block.lines.at(-1))) {
                context.report({
                  loc: { start: block.start.loc.start, end: block.end.loc.end },
                  messageId: 'long',
                  data: { count: String(block.lines.length), max: String(MAX_LINES) },
                });
              }
            }
          },
        };
      },
    },
  },
};
