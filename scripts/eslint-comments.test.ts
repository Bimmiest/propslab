import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import comments from './eslint-comments.mjs';

/** The rule ids the comment rules report for `code`. */
function reports(code: string): (string | null)[] {
  const linter = new Linter();
  return linter
    .verify(
      code,
      [
        {
          files: ['**/*.ts'],
          languageOptions: { parser: tseslint.parser, sourceType: 'module' },
          plugins: { comments },
          rules: {
            'comments/todo-has-issue': 'error',
            'comments/no-commented-out-code': 'error',
            'comments/no-history': 'error',
            'comments/issue-cited-once': 'error',
            'comments/max-lines': 'error',
          },
        },
      ],
      { filename: 'x.ts' },
    )
    .map((m) => m.ruleId);
}

describe('comments/todo-has-issue', () => {
  it.each(['// TODO fix this', '// FIXME: later', '/*\n * XXX check\n */', '// TODO(123): no hash'])(
    'reports %j',
    (c) => {
      expect(reports(`${c}\nexport const a = 1;\n`)).toEqual(['comments/todo-has-issue']);
    },
  );

  it.each(['// TODO(#12): fix this', '// A row that is unclear is a TODO with a reason.'])('passes %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual([]);
  });
});

describe('comments/no-commented-out-code', () => {
  it.each(['// const x = compute(a);\n// return x;', '// doThing(a, b);', '// if (a) {\n//   b();\n// }'])(
    'reports %j',
    (c) => {
      expect(reports(`${c}\nexport const a = 1;\n`)).toEqual(['comments/no-commented-out-code']);
    },
  );

  it.each([
    '// Keep the slot until the worker exits.',
    '// https://example.com/path',
    '// shortcut: one pass only, until inputs pass 10 MB.',
    '// See docs/adr/0001-record-architecture-decisions.md.',
  ])('passes %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual([]);
  });
});

describe('comments/no-history', () => {
  it.each([
    '// It sat at `break`, so the band was empty.',
    '// A Prettier comparison used to sit beside it.',
    '// The walk used to be 44 Tabs, one per row.',
    '// The cap used to have a lower value.',
    '// The key is previously unset.',
    '// Formerly a string.',
    '// Originally a loop.',
    '// The limit changed to 10 MB.',
    '// This is the shape before this change.',
    '// The file was once generated.',
    '/*\n * The walk used to\n * be 44 Tabs.\n */',
    '// The walk used to\n// be 44 Tabs.',
  ])('reports %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual(['comments/no-history']);
  });

  it.each([
    '// The path used to pick the parser.',
    '// The regex is used to find the first match.',
    '// A function used to make the key.',
    '// A key that no longer has a value.',
    '// Keep the slot until the worker exits.',
  ])('passes %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual([]);
  });
});

describe('comments/issue-cited-once', () => {
  it.each([
    '// See #12. The fix is in #12.',
    '// See #12.\n// See #12 again.',
    '/**\n * Cited in Bimmiest/propslab#446.\n * Also Bimmiest/propslab#446.\n */',
    '// See #12 and #12.',
  ])('reports %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual(['comments/issue-cited-once']);
  });

  it('reports each issue that a block repeats', () => {
    expect(reports('// #1 and #1, #2 and #2.\nexport const a = 1;\n')).toEqual([
      'comments/issue-cited-once',
      'comments/issue-cited-once',
    ]);
  });

  it.each([
    '// See #12 and #13.',
    '// See a/b#12 and c/d#12.',
    '// See #12 and a/b#12.',
    '// See #12.\n\n// See #12 in another block.',
    '// https://github.com/a/b/issues/1#12 and https://github.com/a/b/issues/2#12',
    '// See docs/code-style.md#code-comments.',
  ])('passes %j', (c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual([]);
  });
});

describe('comments/max-lines', () => {
  const lines = (n: number, prefix = '// ') => Array.from({ length: n }, (_, i) => `${prefix}Reason ${i + 1}.`);
  const jsdoc = (body: string[]) => ['/**', ...body.map((line) => ` * ${line}`), ' */'].join('\n');

  it.each([
    ['eleven `//` lines', lines(11).join('\n')],
    ['eleven lines of text in a block', jsdoc(lines(11, ''))],
    ['a pointer that is not the last line', [...lines(10), '// See docs/adr/0001-x.md.', '// One more.'].join('\n')],
    ['a last line that points outside docs/', [...lines(10), '// See https://example.com/reason.'].join('\n')],
  ])('reports %s', (_, c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual(['comments/max-lines']);
  });

  it.each([
    ['ten `//` lines', lines(10).join('\n')],
    ['ten lines of text, with blank lines between', jsdoc([...lines(5, ''), '', ...lines(5, '')])],
    ['eleven lines that end with a pointer', [...lines(10), '// See docs/adr/0001-x.md.'].join('\n')],
    ['a pointer to a section', jsdoc([...lines(10, ''), 'See docs/code-style.md#code-comments.'])],
    ['a pointer in a URL', [...lines(10), '// See https://github.com/a/b/blob/main/docs/adr/0002-y.md'].join('\n')],
    ['two blocks of ten lines', `${lines(10).join('\n')}\n\n${lines(10).join('\n')}`],
  ])('passes %s', (_, c) => {
    expect(reports(`${c}\nexport const a = 1;\n`)).toEqual([]);
  });
});
