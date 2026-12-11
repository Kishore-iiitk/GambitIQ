from datetime import datetime

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

# JSONB on Postgres (indexable, compact), plain JSON on SQLite for local dev and tests.
JsonColumn = JSON().with_variant(JSONB(), "postgresql")


class Game(Base):
    """One reviewed game. `analysis` keeps the full engine output so a shared review renders instantly."""

    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    source: Mapped[str] = mapped_column(String(16))  # paste | lichess | chesscom
    source_url: Mapped[str | None] = mapped_column(String(300))
    pgn: Mapped[str] = mapped_column(Text)

    white: Mapped[str | None] = mapped_column(String(100), index=True)
    black: Mapped[str | None] = mapped_column(String(100), index=True)
    white_elo: Mapped[int | None] = mapped_column(Integer)
    black_elo: Mapped[int | None] = mapped_column(Integer)
    result: Mapped[str | None] = mapped_column(String(8))
    event: Mapped[str | None] = mapped_column(String(200))
    played_on: Mapped[str | None] = mapped_column(String(10))  # PGN date, may contain "??"
    opening_eco: Mapped[str | None] = mapped_column(String(8))
    opening_name: Mapped[str | None] = mapped_column(String(200))

    engine: Mapped[str] = mapped_column(String(40))
    depth: Mapped[int] = mapped_column(Integer)
    ply_count: Mapped[int] = mapped_column(Integer)
    white_accuracy: Mapped[float | None] = mapped_column(Float)
    black_accuracy: Mapped[float | None] = mapped_column(Float)
    analysis: Mapped[list] = mapped_column(JsonColumn)

    moves: Mapped[list["Move"]] = relationship(
        back_populates="game", cascade="all, delete-orphan", order_by="Move.ply"
    )


class Move(Base):
    """One labelled move, normalised into rows for SQL analytics (blunders by opening, phase, rating...)."""

    __tablename__ = "moves"
    __table_args__ = (UniqueConstraint("game_id", "ply"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), index=True)
    ply: Mapped[int] = mapped_column(Integer)
    color: Mapped[str] = mapped_column(String(1))
    san: Mapped[str] = mapped_column(String(16))
    uci: Mapped[str] = mapped_column(String(8))
    label: Mapped[str] = mapped_column(String(12), index=True)
    win_before: Mapped[float] = mapped_column(Float)
    win_after: Mapped[float] = mapped_column(Float)
    loss: Mapped[float] = mapped_column(Float)
    accuracy: Mapped[float] = mapped_column(Float)
    best_move: Mapped[str | None] = mapped_column(String(8))

    game: Mapped[Game] = relationship(back_populates="moves")
