/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  inlineScripts,
  pageWithoutComments,
  scriptWithoutComments,
} from '../../scripts/served-files';
import { fillParts } from '../../site/parts/index';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

/** A site's safety rules for every page (`/*`), by header name. */
function rulesFor(headersFile: string): Map<string, string> {
  const block = read(headersFile)
    .split(/\n(?=\/)/)
    .find((part) => part.startsWith('/*\n'))!;
  const rules = new Map<string, string>();
  for (const line of block.split('\n').slice(1)) {
    const match = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (match) rules.set(match[1], match[2]);
  }
  return rules;
}

/** The script hashes a content policy allows. */
const allowedScripts = (policy: string) =>
  /script-src ([^;]+)/
    .exec(policy)![1]
    .split(' ')
    .filter((source) => source.startsWith("'sha256-"));

const SITE_PAGES = [
  'index',
  'mobile/index',
  'automation/index',
  'posts/index',
  'pricing/index',
  'privacy/index',
  'changelog/index',
  'about/index',
  'apply/setup/index',
  'apply/run/index',
  'apply/plan/index',
];

describe('the app site’s safety rules (public/_headers)', () => {
  const rules = rulesFor('public/_headers');
  const policy = rules.get('Content-Security-Policy')!;

  it('allow exactly the inline scripts the served index.html has, by their hash', () => {
    const served = inlineScripts(pageWithoutComments(read('index.html')));
    expect(served).toHaveLength(2);
    expect(allowedScripts(policy).sort()).toEqual([...served].sort());
  });

  it('run no other inline script and let no other site frame the app', () => {
    expect(/script-src ([^;]+)/.exec(policy)![1]).not.toContain('unsafe');
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(rules.get('X-Frame-Options')).toBe('DENY');
  });

  it('keep the browser on https and keep pages out of every cache', () => {
    expect(rules.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
    expect(rules.get('Cache-Control')).toBe('no-cache, no-store, must-revalidate');
  });
});

describe('the product site’s safety rules (site/public/_headers)', () => {
  const rules = rulesFor('site/public/_headers');
  const policy = rules.get('Content-Security-Policy')!;

  it('allow exactly the inline scripts its served pages have, by their hash', () => {
    const served = new Set(
      SITE_PAGES.flatMap((page) =>
        inlineScripts(pageWithoutComments(fillParts(read(`site/${page}.html`)))),
      ),
    );
    expect(allowedScripts(policy).sort()).toEqual([...served].sort());
  });

  it('run no other inline script and let no other site frame a page', () => {
    expect(/script-src ([^;]+)/.exec(policy)![1]).not.toContain('unsafe');
    expect(policy).toContain("frame-ancestors 'none'");
    expect(rules.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
  });
});

describe('served files without comments', () => {
  it('drop HTML, script and style comments but keep the code', () => {
    const page = [
      '<!-- a note from the user -->',
      '<style>/* a note */ .a { color: red; }</style>',
      '<script>// a note\nvar a = "//not a note";</script>',
      '<script type="speculationrules">{"prerender":[]}</script>',
      '<script type="module" src="/main.ts"></script>',
    ].join('\n');
    expect(pageWithoutComments(page)).toBe(
      [
        '',
        '<style> .a { color: red; }</style>',
        '<script>var a = "//not a note";\n</script>',
        '<script type="speculationrules">{"prerender":[]}</script>',
        '<script type="module" src="/main.ts"></script>',
      ].join('\n'),
    );
  });

  it('leave the service worker’s code as it was', () => {
    const worker = read('public/sw.js');
    const served = scriptWithoutComments(worker);
    expect(served).not.toMatch(/^\s*\/\/|\/\*/m);
    expect(served).not.toContain('use strict');
    expect(served).toContain("const PAGE_CACHE = 'northlist-page-v1';");
  });
});
