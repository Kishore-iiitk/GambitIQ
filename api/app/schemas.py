"""Request/response models. JSON uses camelCase to match the TypeScript front end."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

MAX_PLIES = 600

Label = Literal["book", "brilliant", "great", "best", "excellent", "good", "inaccuracy", "mistake", "blunder"]
Platform = Literal["lichess", "chesscom"]
Source = Literal["paste", "lichess", "chesscom"]
UciMove = Annotated[str, Field(pattern=r"^([a-h][1-8]){2}[qrbn]?$")]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# --- Engine output (mirrors web/src/lib/types.ts) ---------------------------------------------


class CpScore(CamelModel):
    type: Literal["cp"]
    value: int


class MateScore(CamelModel):
    type: Literal["mate"]
    moves: int = Field(ge=0)
    winner: Literal["white", "black"]


Score = Annotated[CpScore | MateScore, Field(discriminator="type")]


class EngineLine(CamelModel):
    multipv: int = Field(ge=1, le=10)
    depth: int = Field(ge=0, le=100)
    score: Score
    pv: list[UciMove] = Field(max_length=64)


class PositionAnalysis(CamelModel):
    fen: str = Field(max_length=100)
    depth: int = Field(ge=0, le=100)
    lines: list[EngineLine] = Field(max_length=10)
    best_move: UciMove | None


# --- Reviews -----------------------------------------------------------------------------------


class MoveReview(CamelModel):
    ply: int = Field(ge=1)
    label: Label
    win_before: float = Field(ge=0, le=100)
    win_after: float = Field(ge=0, le=100)
    loss: float = Field(ge=0, le=100)
    accuracy: float = Field(ge=0, le=100)
    best_move: UciMove | None


class Accuracy(CamelModel):
    white: float | None = Field(default=None, ge=0, le=100)
    black: float | None = Field(default=None, ge=0, le=100)


class Opening(CamelModel):
    eco: str = Field(max_length=8)
    name: str = Field(max_length=200)


class ReviewCreate(CamelModel):
    pgn: str = Field(min_length=1, max_length=100_000)
    source: Source = "paste"
    source_url: str | None = Field(default=None, max_length=300, pattern=r"^https://")
    engine: str = Field(max_length=40)
    depth: int = Field(ge=1, le=40)
    analysis: list[PositionAnalysis] = Field(min_length=2, max_length=MAX_PLIES + 1)
    moves: list[MoveReview] = Field(min_length=1, max_length=MAX_PLIES)
    accuracy: Accuracy
    opening: Opening | None = None


class ReviewCreated(CamelModel):
    slug: str


class ReviewOut(CamelModel):
    slug: str
    created_at: datetime
    pgn: str
    source: Source
    source_url: str | None
    engine: str
    depth: int
    analysis: list[PositionAnalysis]
    moves: list[MoveReview]
    accuracy: Accuracy
    opening: Opening | None


# --- Import ------------------------------------------------------------------------------------


class ImportedGame(CamelModel):
    """A game from Lichess or Chess.com, normalised to one shape."""

    id: str
    platform: Platform
    url: str
    white: str
    black: str
    white_elo: int | None
    black_elo: int | None
    result: str  # 1-0, 0-1, 1/2-1/2 or *
    time_class: str | None  # bullet, blitz, rapid, classical, daily, correspondence
    played_at: datetime | None
    opening: str | None
    pgn: str


# --- Player statistics -------------------------------------------------------------------------

Outcome = Literal["win", "draw", "loss"]
Phase = Literal["opening", "middlegame", "endgame"]


class Record(CamelModel):
    games: int
    wins: int
    draws: int
    losses: int
    average_accuracy: float | None


class ColorRecord(Record):
    color: Literal["w", "b"]


class GamePoint(CamelModel):
    """One of the player's games, oldest first: the accuracy-over-time series and the games list."""

    slug: str
    date: str  # YYYY-MM-DD: the date played, or the date saved when the PGN has none
    color: Literal["w", "b"]
    accuracy: float | None
    outcome: Outcome | None
    opponent: str | None
    elo: int | None
    opponent_elo: int | None
    opening: str | None
    plies: int
    source_url: str | None


class PhaseStats(CamelModel):
    phase: Phase
    moves: int
    average_accuracy: float | None
    inaccuracies: int
    mistakes: int
    blunders: int


class OpeningStats(CamelModel):
    eco: str | None
    name: str
    games: int
    score: float  # points per game for the player: win 1, draw 0.5
    average_accuracy: float | None
    mistakes: int
    blunders: int


class PlayerStats(CamelModel):
    player: str
    record: Record
    by_color: list[ColorRecord]
    labels: dict[str, int]
    phases: list[PhaseStats]
    openings: list[OpeningStats]
    games: list[GamePoint]
