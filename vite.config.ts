import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export default defineConfig({
  // Relative URLs, so the built site works from any folder or sub-path.
  base: './',
  plugins: [
    {
      name: 'book-title',
      transformIndexHtml(html) {
        const meta = JSON.parse(readFileSync('content/book.json', 'utf8'));
        return html.replaceAll('%BOOK_TITLE%', escapeHtml(meta.title));
      },
    },
  ],
});
