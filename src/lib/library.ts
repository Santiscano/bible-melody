/** `bookTitle` is missing on chapters published before it existed. */
type ChapterRef = { versionId: string; ref: string; title: string; bookTitle?: string };

export type Book = {
  title: string;
  href: string;
  chapters: { n: number; title: string; href: string }[];
};

const BIBLE_ORDER =
  "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split(
    " ",
  );

/** Published chapters as books, in the order of the Bible. */
export function groupByBook(chapters: ChapterRef[]): Book[] {
  const books = new Map<string, Book & { order: number }>();
  for (const { versionId, ref, title, bookTitle } of chapters) {
    const [code, n] = ref.split(".");
    const position = BIBLE_ORDER.indexOf(code);
    const href = `/bible/${versionId}/${code}`;
    const book = books.get(href) ?? {
      title: bookTitle ?? title.replace(/ \d+$/, ""),
      href,
      chapters: [],
      order: position < 0 ? BIBLE_ORDER.length : position,
    };
    book.chapters.push({ n: Number(n), title, href: `/read/${versionId}/${ref}` });
    books.set(href, book);
  }
  return [...books.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ title, href, chapters }) => ({ title, href, chapters }));
}
