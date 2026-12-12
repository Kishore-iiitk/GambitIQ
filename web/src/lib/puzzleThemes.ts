/**
 * Friendly names for Lichess puzzle themes, grouped for the trainer's theme picker. Themes the
 * puzzle set does not contain are left out of the picker; unknown ones get a name from their key.
 */
export const THEME_GROUPS: { name: string; themes: [string, string][] }[] = [
  {
    name: "Tactics",
    themes: [
      ["fork", "Fork"],
      ["pin", "Pin"],
      ["skewer", "Skewer"],
      ["discoveredAttack", "Discovered attack"],
      ["discoveredCheck", "Discovered check"],
      ["doubleCheck", "Double check"],
      ["hangingPiece", "Hanging piece"],
      ["trappedPiece", "Trapped piece"],
      ["sacrifice", "Sacrifice"],
      ["deflection", "Deflection"],
      ["attraction", "Attraction"],
      ["capturingDefender", "Remove the defender"],
      ["interference", "Interference"],
      ["intermezzo", "In-between move"],
      ["clearance", "Clearance"],
      ["xRayAttack", "X-ray attack"],
      ["quietMove", "Quiet move"],
      ["defensiveMove", "Defensive move"],
      ["zugzwang", "Zugzwang"],
      ["attackingF2F7", "Attacking f2 / f7"],
    ],
  },
  {
    name: "Checkmates",
    themes: [
      ["mateIn1", "Mate in 1"],
      ["mateIn2", "Mate in 2"],
      ["mateIn3", "Mate in 3"],
      ["mateIn4", "Mate in 4"],
      ["backRankMate", "Back-rank mate"],
      ["smotheredMate", "Smothered mate"],
      ["anastasiaMate", "Anastasia's mate"],
      ["arabianMate", "Arabian mate"],
      ["bodenMate", "Boden's mate"],
      ["doubleBishopMate", "Double bishop mate"],
      ["dovetailMate", "Dovetail mate"],
      ["hookMate", "Hook mate"],
      ["mateIn5", "Mate in 5 or more"],
      ["killBoxMate", "Kill box mate"],
      ["vukovicMate", "Vukovic mate"],
      ["cornerMate", "Corner mate"],
      ["epauletteMate", "Epaulette mate"],
      ["operaMate", "Opera mate"],
      ["morphysMate", "Morphy's mate"],
      ["pillsburysMate", "Pillsbury's mate"],
      ["balestraMate", "Balestra mate"],
      ["blindSwineMate", "Blind swine mate"],
      ["swallowstailMate", "Swallow's tail mate"],
      ["triangleMate", "Triangle mate"],
    ],
  },
  {
    name: "Pawns and kings",
    themes: [
      ["promotion", "Promotion"],
      ["underPromotion", "Underpromotion"],
      ["advancedPawn", "Advanced pawn"],
      ["enPassant", "En passant"],
      ["exposedKing", "Exposed king"],
      ["kingsideAttack", "Kingside attack"],
      ["queensideAttack", "Queenside attack"],
      ["castling", "Castling"],
    ],
  },
  {
    name: "Phase",
    themes: [
      ["opening", "Opening"],
      ["middlegame", "Middlegame"],
      ["endgame", "Endgame"],
      ["pawnEndgame", "Pawn endgame"],
      ["rookEndgame", "Rook endgame"],
      ["bishopEndgame", "Bishop endgame"],
      ["knightEndgame", "Knight endgame"],
      ["queenEndgame", "Queen endgame"],
      ["queenRookEndgame", "Queen and rook endgame"],
    ],
  },
  {
    name: "Length and goal",
    themes: [
      ["oneMove", "One move"],
      ["short", "Short (2 moves)"],
      ["long", "Long (3 moves)"],
      ["veryLong", "Very long (4+ moves)"],
      ["mate", "Checkmate"],
      ["crushing", "Crushing"],
      ["advantage", "Advantage"],
      ["equality", "Equality"],
    ],
  },
];

const NAMES = new Map(THEME_GROUPS.flatMap((g) => g.themes));

/** "discoveredAttack" → "Discovered attack". */
export function themeName(key: string): string {
  return NAMES.get(key) ?? key.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c: string) => ` ${c.toLowerCase()}`);
}

/**
 * Themes shown after a puzzle and counted in the per-theme record. Length, phase and evaluation
 * tags ("short", "middlegame", "advantage") describe the puzzle rather than what it teaches.
 */
const NOT_A_SKILL = new Set([
  "oneMove", "short", "long", "veryLong", "crushing", "advantage", "equality", "mate",
  "opening", "middlegame", "endgame", "master", "masterVsMaster", "superGM", "playerWithBlack",
]);

export function skillThemes(themes: string[]): string[] {
  return themes.filter((t) => !NOT_A_SKILL.has(t));
}
