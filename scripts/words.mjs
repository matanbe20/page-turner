// Counts the words in each chapter file and in the whole book, for both languages.
import { readFileSync, readdirSync } from 'node:fs';

for (const [language, path] of [['English', '../content/chapters/'], ['Hebrew', '../content/he/chapters/']]) {
  const dir = new URL(path, import.meta.url);
  let total = 0;
  console.log(language);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
    const text = readFileSync(new URL(file, dir), 'utf8').replace(/[*_#>]/g, ' ');
    const words = text.split(/[\s—]+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    total += words;
    console.log(`${file}  ${String(words).padStart(6)}`);
  }
  console.log(`total  ${String(total).padStart(6)}`);
}
