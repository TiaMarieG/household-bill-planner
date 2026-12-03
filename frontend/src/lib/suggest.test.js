import { describe, expect, it } from "vitest";
import { suggestExtra } from "./suggest.js";

const weeks = (start, remainings, days = 7) =>
  remainings.map((remaining, index) => {
    const from = new Date(Date.UTC(2026, 11, start + index * days));
    const to = new Date(Date.UTC(2026, 11, start + index * days + days - 1));
    return { start: from.toISOString().slice(0, 10), end: to.toISOString().slice(0, 10), remaining };
  });

describe("suggestExtra", () => {
  it("suggests nothing when a later week drops below the cushion, even with money now", () => {
    const result = suggestExtra(weeks(4, ["1000.00", "40.00", "900.00"]), "2026-12-05");

    expect(result).toMatchObject({ oneTime: "0", monthly: "0", lowestWeekStart: "2026-12-11", lowestBalance: "40.00" });
  });

  it("offers the lowest coming balance above the cushion as a one-time amount", () => {
    expect(suggestExtra(weeks(4, ["1800.00", "1200.00", "1500.00"]), "2026-12-05").oneTime).toBe("700");
  });

  it("keeps every week above the cushion once monthly payments add up", () => {
    const result = suggestExtra(weeks(4, ["1000.00", "1200.00", "1400.00", "1600.00"]), "2026-12-05");

    expect(result.monthly).toBe("1191");
    expect(result.oneTime).toBe("500");
    expect(result.throughDate).toBe("2026-12-31");
  });

  it("converts per two-week period into per month", () => {
    expect(suggestExtra(weeks(4, ["1000.00", "1600.00"], 14), "2026-12-05").monthly).toBe("1083");
  });

  it("starts from the week containing today and ignores earlier weeks", () => {
    expect(suggestExtra(weeks(4, ["100.00", "900.00", "950.00"]), "2026-12-12").oneTime).toBe("400");
  });

  it("returns nothing when no week contains today", () => {
    expect(suggestExtra(weeks(4, ["900.00"]), "2027-03-01")).toBeNull();
  });

  it("takes a different cushion", () => {
    expect(suggestExtra(weeks(4, ["1200.00"]), "2026-12-05", "1000.00").oneTime).toBe("200");
  });
});
