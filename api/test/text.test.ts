import { describe, expect, it } from "vitest";
import { LABEL_TEXT_LIMIT, cleanLabelText, truncateText } from "../src/text.js";

describe("label text", () => {
  it("collapses runs of spaces and blank lines", () => {
    expect(cleanLabelText("Dose   once.\r\n\r\n\r\nThen stop.  ")).toBe("Dose once.\n\nThen stop.");
  });

  it("truncates long text on a word boundary and marks the cut", () => {
    const words = Array.from({ length: 400 }, () => "alpha").join(" ");
    const truncated = truncateText(words);

    expect(truncated.endsWith("…")).toBe(true);
    expect(truncated.length).toBeLessThanOrEqual(LABEL_TEXT_LIMIT + 1);
    expect(truncated.includes("alpha")).toBe(true);
    expect(truncated.slice(0, -1).endsWith(" ")).toBe(false);
  });
});
