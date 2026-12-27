export type Lang = 'en' | 'he';

/** Everything the app itself says, as opposed to the book. */
export interface Strings {
  dir: 'ltr' | 'rtl';
  /** Fonts to load before measuring text, in CSS shorthand. */
  fonts: string[];
  /** A letter of the alphabet, for the text size buttons. */
  letter: string;
  /** The language button offers the other language, in that language. */
  otherLanguage: string;
  otherLanguageShort: string;
  toolbar: string;
  book: string;
  slider: string;
  smaller: string;
  larger: string;
  night: string;
  sound: string;
  previous: string;
  next: string;
  chapters: string;
  close: string;
  cover: string;
  titlePage: string;
  contents: string;
  backCover: string;
  chapter(index: number): string;
  /** "12–13 of 240" */
  pageOf(pages: string, total: number): string;
  /** Spoken description of a place inside a chapter. */
  spoken(chapter: string, place: string): string;
}

const EN_NUMERALS =
  'One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen Twenty'.split(' ');

const HE_NUMERALS =
  'ראשון שני שלישי רביעי חמישי שישי שביעי שמיני תשיעי עשירי אחד־עשר שנים־עשר שלושה־עשר ארבעה־עשר חמישה־עשר שישה־עשר שבעה־עשר שמונה־עשר תשעה־עשר עשרים'.split(' ');

export const STRINGS: Record<Lang, Strings> = {
  en: {
    dir: 'ltr',
    fonts: ['400', 'italic 400', '600', 'italic 600'].map((style) => `${style} 20px "EB Garamond"`),
    letter: 'A',
    otherLanguage: 'קריאה בעברית',
    otherLanguageShort: 'עב',
    toolbar: 'Reading controls',
    book: 'Book',
    slider: 'Place in the book',
    smaller: 'Smaller text',
    larger: 'Larger text',
    night: 'Night mode',
    sound: 'Page-turn sound',
    previous: 'Previous page',
    next: 'Next page',
    chapters: 'Chapters',
    close: 'Close',
    cover: 'Cover',
    titlePage: 'Title page',
    contents: 'Contents',
    backCover: 'Back cover',
    chapter: (index) => `Chapter ${EN_NUMERALS[index] ?? index + 1}`,
    pageOf: (pages, total) => `${pages} of ${total}`,
    spoken: (chapter, place) => `${chapter}, page ${place}`,
  },
  he: {
    dir: 'rtl',
    fonts: ['400', '500', '700'].map((style) => `${style} 20px "Frank Ruhl Libre"`),
    letter: 'א',
    otherLanguage: 'Read in English',
    otherLanguageShort: 'EN',
    toolbar: 'פקדי קריאה',
    book: 'ספר',
    slider: 'מיקום בספר',
    smaller: 'הקטנת הטקסט',
    larger: 'הגדלת הטקסט',
    night: 'מצב לילה',
    sound: 'צליל דפדוף',
    previous: 'העמוד הקודם',
    next: 'העמוד הבא',
    chapters: 'פרקים',
    close: 'סגירה',
    cover: 'כריכה',
    titlePage: 'עמוד השער',
    contents: 'תוכן העניינים',
    backCover: 'כריכה אחורית',
    chapter: (index) => `פרק ${HE_NUMERALS[index] ?? index + 1}`,
    pageOf: (pages, total) => `${pages} מתוך ${total}`,
    spoken: (chapter, place) => `${chapter}, עמוד ${place}`,
  },
};

export const otherLang = (lang: Lang): Lang => (lang === 'en' ? 'he' : 'en');
