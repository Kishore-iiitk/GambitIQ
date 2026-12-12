import { describe, expect, it } from "vitest";
import { materialSwing, motifsOf } from "./tactics";

describe("motifsOf", () => {
  it("finds a knight fork of king and rook", () => {
    const [m] = motifsOf("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "d5c7");
    expect(m.kind).toBe("fork");
    if (m.kind === "fork") expect(m.targets.map((t) => t.type).sort()).toEqual(["k", "r"]);
  });

  it("finds a pin against the king", () => {
    const [m] = motifsOf("4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1", "f1b5");
    expect(m).toMatchObject({ kind: "pin", pinned: { square: "c6", type: "n" }, behind: { type: "k" } });
  });

  it("finds a skewer through the king", () => {
    const [m] = motifsOf("8/6r1/8/4k3/8/8/8/K3B3 w - - 0 1", "e1c3");
    expect(m).toMatchObject({ kind: "skewer", front: { type: "k" }, behind: { square: "g7", type: "r" } });
  });

  it("finds a discovered attack on the queen", () => {
    const motifs = motifsOf("4q2k/8/8/8/4B3/8/8/K3R3 w - - 0 1", "e4f3");
    expect(motifs).toContainEqual(expect.objectContaining({ kind: "discovered", target: expect.objectContaining({ type: "q" }) }));
  });

  it("does not call castling a discovered attack", () => {
    expect(motifsOf("r3k3/8/8/8/8/8/8/4K2R w K - 0 1", "e1g1").map((m) => m.kind)).not.toContain("discovered");
  });

  it("recognises a back-rank mate", () => {
    expect(motifsOf("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8")).toEqual([{ kind: "checkmate", backRank: true }]);
  });

  it("finds a trapped knight in the corner", () => {
    expect(motifsOf("4k3/8/8/8/8/1P6/8/n1K5 w - - 0 1", "c1b2")).toContainEqual(
      expect.objectContaining({ kind: "trapped", piece: expect.objectContaining({ square: "a1", type: "n" }) }),
    );
  });

  it("does not call it a pin when the piece behind is worth no more than the pinner", () => {
    // Queen to b7 lines up the c6 pawn with the queen on d5: a queen trade, not a pin.
    expect(motifsOf("4k3/8/2p5/3q4/8/8/8/1Q2K3 w - - 0 1", "b1b7").map((m) => m.kind)).not.toContain("pin");
  });

  it("sees pressure on a piece pinned to its king", () => {
    // Bb5 pins the rook on d7 to the king; Rd1 attacks it again.
    const motifs = motifsOf("4k3/3r4/8/1B6/8/8/8/R3K3 w - - 0 1", "a1d1");
    expect(motifs).toContainEqual(expect.objectContaining({ kind: "pressure", target: expect.objectContaining({ square: "d7" }) }));
    expect(motifs.map((m) => m.kind)).not.toContain("trapped");
  });

  it("is empty for a quiet move", () => {
    expect(motifsOf("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "e2e4")).toEqual([]);
  });
});

describe("materialSwing", () => {
  it("counts the whole exchange, not half of it", () => {
    // Qxd6 cxd6: a pawn for the queen.
    expect(materialSwing("4k3/2p5/3p4/8/8/8/8/3QK3 w - - 0 1", ["d1d6", "c7d6"]).gain).toBe(-8);
  });

  it("does not stop counting halfway through an exchange at the horizon", () => {
    // Qxd6 cxd6 with a 1-ply horizon: the recapture is the next move, so the queen grab is not "settled".
    expect(materialSwing("4k3/2p5/3p4/8/8/8/8/3QK3 w - - 0 1", ["d1d6", "c7d6"], 1).gain).toBe(0);
  });

  it("remembers when material was given up first", () => {
    // Rxd5 cxd5 leaves White two points down, then Qxh8+ comes out three up.
    const swing = materialSwing("4k2r/8/2p5/3n4/8/8/8/3RK2Q w - - 0 1", ["d1d5", "c6d5", "h1h8"]);
    expect(swing.gain).toBe(3);
    expect(swing.worst).toBe(-2);
  });

  it("does not treat a plain trade as giving material away", () => {
    // Nxe5 (a pawn) Nxe5, then Rxe5 straight back on the same square.
    const swing = materialSwing("4k3/8/2n5/4p3/8/5N2/8/4RK2 w - - 0 1", ["f3e5", "c6e5", "e1e5"]);
    expect(swing.gain).toBe(1);
    expect(swing.worst).toBe(0);
  });

  it("credits a fork once the line wins the rook", () => {
    const swing = materialSwing("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", ["d5c7", "e8d7", "c7a8"]);
    expect(swing).toEqual({ gain: 5, won: ["r"], lost: [], later: ["r"], worst: 0 });
  });
});
