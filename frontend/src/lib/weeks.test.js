import { describe, expect, it } from "vitest";
import {
  describeCycle,
  describeRows,
  everyoneSharesPayday,
  monthlyFromTransfer,
  mostFrequentlyPaid,
  sameCycle,
  scaledTransfer,
} from "./weeks.js";

const person = (name, anchor_payday, weeks_per_period = 1) => ({ name, anchor_payday, weeks_per_period });

describe("sameCycle", () => {
  it("matches paydays a whole cycle apart in either direction", () => {
    expect(sameCycle("2026-11-27", 1, "2026-10-02", 1)).toBe(true);
    expect(sameCycle("2026-11-13", 2, "2026-12-11", 2)).toBe(true);
  });

  it("rejects the other week of a two-week cycle, another weekday or another spacing", () => {
    expect(sameCycle("2026-11-13", 2, "2026-12-04", 2)).toBe(false);
    expect(sameCycle("2026-11-27", 1, "2026-11-26", 1)).toBe(false);
    expect(sameCycle("2026-11-27", 1, "2026-11-27", 2)).toBe(false);
  });
});

describe("words", () => {
  it("describes the cycle and the rows", () => {
    expect(describeCycle("2026-11-27", 1)).toBe("Every Friday");
    expect(describeCycle("2026-12-03", 2)).toBe("Every other Thursday");
    expect(describeCycle("2026-11-30", 3)).toBe("Every 3 weeks on Monday");
    expect(describeRows("2026-11-27", 1)).toBe("Weeks run Friday to Thursday");
    expect(describeRows("2026-12-03", 2)).toBe("Two-week rows run Thursday to Wednesday");
  });
});

describe("choosing whose payday", () => {
  it("knows when everyone is paid on the same days", () => {
    expect(everyoneSharesPayday([person("Alex", "2026-11-27"), person("Sam", "2026-12-04")])).toBe(true);
    expect(everyoneSharesPayday([person("Alex", "2026-11-27"), person("Sam", "2026-12-03", 2)])).toBe(false);
    expect(everyoneSharesPayday([])).toBe(false);
  });

  it("recommends the person paid most often, the first on a tie", () => {
    const sam = person("Sam", "2026-12-03", 2);
    const alex = person("Alex", "2026-11-27");
    expect(mostFrequentlyPaid([sam, alex])).toBe(alex);
    expect(mostFrequentlyPaid([alex, person("Blair", "2026-11-26")])).toBe(alex);
    expect(mostFrequentlyPaid([])).toBeNull();
  });
});

describe("savings when paydays change spacing", () => {
  it("scales a transfer to keep the month about the same", () => {
    expect(scaledTransfer("50.01", 1, 2)).toBe("100.02");
    expect(scaledTransfer("100.01", 2, 1)).toBe("50.01");
  });

  it("works out about a month", () => {
    expect(monthlyFromTransfer("100.00", 1)).toBe("433.33");
    expect(monthlyFromTransfer("100.00", 2)).toBe("216.67");
  });
});
