import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const ROOT_DIR = resolve('.');
const SRC_DIR = resolve(ROOT_DIR, 'src');
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');

/**
 * Recursively collect all files matching extensions
 * @param {string} dir
 * @param {string[]} extensions
 * @returns {string[]}
 */
function getFiles(dir, extensions) {
  const results = [];
  try {
    const list = readdirSync(dir);
    for (const file of list) {
      if (file === 'node_modules' || file === '.git' || file === 'dist') continue;
      const fullPath = resolve(dir, file);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        results.push(...getFiles(fullPath, extensions));
      } else {
        const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
        if (extensions.includes(ext)) {
          results.push(fullPath);
        }
      }
    }
  } catch {
    // Ignore unreadable dirs
  }
  return results;
}

const jsFiles = [
  ...getFiles(SRC_DIR, ['.js', '.mjs', '.ts']),
  ...getFiles(PUBLIC_DIR, ['.js', '.mjs', '.ts']),
];
const htmlFiles = getFiles(ROOT_DIR, ['.html']);
const allFilesToCheck = [...new Set([...jsFiles, ...htmlFiles])];

const violations = [];

// Allowed exception: src/ui/icons.js is allowed to use innerHTML for static SVGs
const ICONS_FILE_REL = 'src/ui/icons.js'.replace(/\//g, '\\');
const ICONS_FILE_REL_FWD = 'src/ui/icons.js';

// Stub source contains the literal XSS test payload strings required by Step 6
const STUB_FILE_REL = 'src/data/stubSource.js'.replace(/\//g, '\\');
const STUB_FILE_REL_FWD = 'src/data/stubSource.js';

for (const filePath of allFilesToCheck) {
  const relPath = relative(ROOT_DIR, filePath);
  const isIconsFile = relPath === ICONS_FILE_REL || relPath === ICONS_FILE_REL_FWD;
  const isStubFile = relPath === STUB_FILE_REL || relPath === STUB_FILE_REL_FWD;
  const isHtml = relPath.endsWith('.html');
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNum = i + 1;
    let code = rawLine;

    // Handle multi-line block comments for JS
    if (!isHtml) {
      if (inBlockComment) {
        const closeIdx = code.indexOf('*/');
        if (closeIdx !== -1) {
          inBlockComment = false;
          code = code.slice(closeIdx + 2);
        } else {
          continue; // Entire line is inside block comment
        }
      }

      while (code.includes('/*')) {
        const startIdx = code.indexOf('/*');
        const endIdx = code.indexOf('*/', startIdx + 2);
        if (endIdx !== -1) {
          code = code.slice(0, startIdx) + code.slice(endIdx + 2);
        } else {
          code = code.slice(0, startIdx);
          inBlockComment = true;
          break;
        }
      }

      // Strip single-line comments
      const singleLineCommentIdx = code.indexOf('//');
      if (singleLineCommentIdx !== -1) {
        code = code.slice(0, singleLineCommentIdx);
      }
    } else {
      // In HTML, strip HTML comments <!-- ... -->
      code = code.replace(/<!--[\s\S]*?-->/g, '');
    }

    const trimmedCode = code.trim();
    if (!trimmedCode) continue;

    // Check 1: console calls (log, warn, error, debug, info, etc.)
    if (/\bconsole\s*\.\s*[a-zA-Z_]+/.test(trimmedCode)) {
      violations.push({
        file: relPath,
        line: lineNum,
        reason: 'Forbidden console.* call detected',
        content: rawLine.trim(),
      });
    }

    // Check 2: DOM sinks (innerHTML, outerHTML, insertAdjacentHTML, document.write)
    if (!isIconsFile) {
      if (/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment)\b/.test(trimmedCode)) {
        violations.push({
          file: relPath,
          line: lineNum,
          reason: 'Forbidden DOM injection sink detected (innerHTML/outerHTML/insertAdjacentHTML/document.write)',
          content: rawLine.trim(),
        });
      }
    }

    // Check 3: inline on* attributes / handlers (e.g. onclick=, onload=, onerror=)
    if (isHtml) {
      if (/\bon[a-z]+\s*=/i.test(trimmedCode)) {
        violations.push({
          file: relPath,
          line: lineNum,
          reason: 'Forbidden inline on* attribute detected in HTML',
          content: rawLine.trim(),
        });
      }
    } else if (!isStubFile) {
      // In JS files: check for inline HTML handler markup or DOM on* assignments or setAttribute('on...')
      if (
        /<[a-z0-9-]+[^>]*\bon[a-z]+\s*=/i.test(trimmedCode) ||
        /\.\s*on(click|load|error|change|input|submit|focus|blur|keydown|keyup)\s*=(?!=)/i.test(trimmedCode) ||
        /setAttribute\(\s*['"]on[a-z]+/i.test(trimmedCode)
      ) {
        violations.push({
          file: relPath,
          line: lineNum,
          reason: 'Forbidden inline on* handler/attribute detected',
          content: rawLine.trim(),
        });
      }
    }
  }
}

if (violations.length > 0) {
  console.error('\n======================================================');
  console.error(` SAFETY CHECK FAILED: ${violations.length} violation(s) found!`);
  console.error('======================================================\n');
  for (const v of violations) {
    console.error(`- [${v.reason}]`);
    console.error(`  File: ${v.file}:${v.line}`);
    console.error(`  Code: ${v.content}\n`);
  }
  process.exit(1);
} else {
  console.log(`Safety check passed: Scanned ${allFilesToCheck.length} files. 0 violations found.`);
  process.exit(0);
}
