// Writes docs/privacy-policy.md and docs/terms.md from the texts shown in the app
// (src/content/legal.ts), so the store listing and the app never disagree.
// Run: npx tsx scripts/export-legal.ts
import { writeFileSync } from 'node:fs';
import { PRIVACY, TERMS } from '../src/content/legal';

const HEADINGS = new Set([
  'What you can do without an account',
  'If you create an account',
  'Audio and downloads',
  'Notifications',
  "What we don't do",
  'Deleting your data',
  'Children',
  'Contact',
  'The content',
  'Your account',
  'Acceptable use',
  'Audio',
  'No warranty',
  'Changes',
]);

function toMarkdown(title: string, text: string): string {
  const body = text
    .split('\n')
    .map((line) => (HEADINGS.has(line.trim()) ? `\n## ${line.trim()}\n` : line.replace(/^• /, '- ')))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  return `# ${title}\n\n${body.trim()}\n`;
}

writeFileSync('docs/privacy-policy.md', toMarkdown('Gitazen privacy policy', PRIVACY));
writeFileSync('docs/terms.md', toMarkdown('Gitazen terms of use', TERMS));
console.log('wrote docs/privacy-policy.md and docs/terms.md');
