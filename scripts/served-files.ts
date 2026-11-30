/**
 * The files Cloudflare Pages serves as they are: the pages, their inline scripts and the plain files
 * from `public/` (`sw.js`, `404.html`, the privacy policy). Their comments stay in the repository: the
 * build serves them without, because the Google security review's scan (CASA) fails any served
 * comment with words like "user" or "from" in it (owner, 30 Nov 2026). Bundled scripts lose their
 * comments when Vite minifies them.
 *
 * The inline scripts left after this are the ones the safety rules in `public/_headers` and
 * `site/public/_headers` allow by their hash (`inlineScripts`); a test keeps the two in step.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;
const INLINE_SCRIPT = /(<script\b(?![^>]*\bsrc=)([^>]*)>)([\s\S]*?)(<\/script>)/gi;
const STYLE = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi;
/** Script types that hold JavaScript; others (speculation rules, JSON) hold data and stay as they are. */
const JAVASCRIPT_TYPE = /^\s*(?:type\s*=\s*["']?(?:module|text\/javascript)["']?)?\s*$/i;

/** JavaScript without its comments. TypeScript reads and prints it, so code that looks like a comment stays. */
export function scriptWithoutComments(code: string): string {
  return ts.transpileModule(code, {
    compilerOptions: {
      removeComments: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      alwaysStrict: false,
    },
  }).outputText;
}

/** A page without HTML comments, and without the comments in its inline scripts and styles. */
export function pageWithoutComments(html: string): string {
  return html
    .replace(
      STYLE,
      (_, open: string, css: string, close: string) => open + css.replace(CSS_COMMENT, '') + close,
    )
    .replace(
      INLINE_SCRIPT,
      (whole: string, open: string, attributes: string, code: string, close: string) => {
        const id = attributes.replace(/\bid\s*=\s*["'][^"']*["']/i, '');
        return JAVASCRIPT_TYPE.test(id) ? open + scriptWithoutComments(code) + close : whole;
      },
    )
    .replace(HTML_COMMENT, '');
}

/** The hashes of a served page's inline scripts, as the safety rules write them: `'sha256-…'`. */
export function inlineScripts(html: string): string[] {
  return [...html.matchAll(INLINE_SCRIPT)].map(
    ([, , , code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  );
}

/**
 * Serves every built page and the listed plain files from `public/` without comments. The plain
 * files are cleaned in `closeBundle`, when Vite has copied them; list this plugin before any plugin
 * that renames them there.
 */
export function servedWithoutComments(outDir: string, plainFiles: string[]): Plugin {
  return {
    name: 'served-without-comments',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: pageWithoutComments },
    closeBundle() {
      for (const name of plainFiles) {
        const file = path.join(outDir, name);
        if (!existsSync(file))
          this.error(`${name} was not built, so it could not be served without comments.`);
        const text = readFileSync(file, 'utf8');
        writeFileSync(
          file,
          name.endsWith('.html') ? pageWithoutComments(text) : scriptWithoutComments(text),
        );
      }
    },
  };
}
