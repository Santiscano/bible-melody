import { describe, expect, it } from "vitest";
import { groupByBook, groupByTestament } from "@/lib/library";

const chapter = (ref: string, title: string) => ({ versionId: "TEST", ref, title });

describe("S-022 AC2 books", () => {
  it("makes one entry per book with its chapters", () => {
    const books = groupByBook([chapter("JHN.1", "Juan 1"), chapter("JHN.10", "Juan 10")]);
    expect(books).toEqual([
      {
        title: "Juan",
        href: "/bible/TEST/JHN",
        testament: "new",
        chapters: [
          { n: 1, title: "Juan 1", href: "/read/TEST/JHN.1" },
          { n: 10, title: "Juan 10", href: "/read/TEST/JHN.10" },
        ],
      },
    ]);
  });
  it("orders books as the Bible does and keeps numbers that belong to the name", () => {
    const books = groupByBook([
      chapter("1JN.1", "1 Juan 1"),
      chapter("XXX.1", "Otro 1"),
      chapter("JHN.1", "Juan 1"),
      chapter("GEN.1", "Génesis 1"),
    ]);
    expect(books.map((b) => b.title)).toEqual(["Génesis", "Juan", "1 Juan", "Otro"]);
  });
  it("S-023 uses the name of the book when a chapter has its own", () => {
    const psalm = { ...chapter("PSA.23", "Salmo 23"), bookTitle: "Salmos" };
    expect(groupByBook([psalm])[0].title).toBe("Salmos");
  });
});

describe("S-041 testaments", () => {
  it("AC1 AC2 separates the testaments and keeps the order of the Bible in each", () => {
    const refs = [
      "COL",
      "PSA",
      "1CO",
      "MAT",
      "JHN",
      "2CO",
      "GEN",
      "ROM",
      "MAL",
      "PHP",
      "GAL",
      "EPH",
    ];
    const groups = groupByTestament(groupByBook(refs.map((code) => chapter(`${code}.1`, code))));
    expect(groups.map(({ testament, books }) => [testament, books.map((b) => b.title)])).toEqual([
      ["old", ["GEN", "PSA", "MAL"]],
      ["new", ["MAT", "JHN", "ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL"]],
    ]);
  });
  it("AC1 leaves out a testament without books", () => {
    const groups = groupByTestament(groupByBook([chapter("JHN.1", "Juan 1")]));
    expect(groups.map(({ testament }) => testament)).toEqual(["new"]);
    expect(groupByTestament([])).toEqual([]);
  });
});
