import { describe, expect, it } from "vitest";
import { hangingLoss, materialBalance, materialLostToReply } from "./material";
import { parsePgn } from "./pgn";
import { SAMPLE_PGN } from "./sampleGames";

const game = parsePgn(SAMPLE_PGN);
const find = (san: string) => game.moves.find((m) => m.san === san)!;

describe("materialBalance", () => {
  it("is zero at the start and symmetric", () => {
    expect(materialBalance(game.fens[0], "w")).toBe(0);
    const fen = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"; // White has an extra rook
    expect(materialBalance(fen, "w")).toBe(5);
    expect(materialBalance(fen, "b")).toBe(-5);
  });
});

describe("hangingLoss", () => {
  it("sees the queen left en prise by 16. Qb8+", () => {
    expect(hangingLoss(find("Qb8+"))).toBe(9);
  });

  it("is zero for a safe developing move", () => {
    expect(hangingLoss(find("Nc3"))).toBe(0);
  });

  it("nets out material the move captured (Rxd7 takes a knight, can be taken back)", () => {
    expect(hangingLoss(find("Rxd7"))).toBeLessThan(2);
  });
});

describe("materialLostToReply", () => {
  it("finds the exchange sacrifice 13. Rxd7 Rxd7 14. Rd1 (rook for knight = 2)", () => {
    expect(materialLostToReply(find("Rxd7"), ["d8d7", "h1d1"])).toBe(2);
  });

  it("ignores a normal trade that is recaptured", () => {
    // 4. dxe5 Bxf3 5. Qxf3: bishop for knight, material level after the recapture.
    expect(materialLostToReply(find("dxe5"), ["g4f3", "d1f3"])).toBe(0);
  });

  it("ignores lines where the opponent's reply is not a capture", () => {
    // 12. O-O-O Rd8 13. Rxd7: the later exchange sacrifice belongs to 13. Rxd7, not to castling.
    expect(materialLostToReply(find("O-O-O"), ["a8d8", "d1d7", "f6d7", "b5d7"])).toBe(0);
  });

  it("returns 0 for an empty line", () => {
    expect(materialLostToReply(find("Nc3"), [])).toBe(0);
  });
});
