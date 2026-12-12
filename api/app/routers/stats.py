"""Player statistics, computed in SQL from the saved reviews.

A player is matched by name, case-insensitively, as White or Black. When the same online game was saved
more than once only the latest copy counts.
"""

import re

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import Select, and_, case, func, literal, or_, select, union_all
from sqlalchemy.orm import Session

from ..db import get_session
from ..models import Game, Move
from ..schemas import ColorRecord, GamePoint, OpeningStats, PhaseStats, PlayerStats, Record

router = APIRouter(prefix="/stats", tags=["stats"])

OPENING_PLIES = 20  # moves 1-10
MIDDLEGAME_PLIES = 60  # moves 11-30; everything later counts as the endgame
MAX_GAMES = 500
TOP_OPENINGS = 10


def _latest_copies():
    """Games that are not an older copy of the same online game."""
    newest = select(func.max(Game.id)).where(Game.source_url.is_not(None)).group_by(Game.source_url)
    return or_(Game.source_url.is_(None), Game.id.in_(newest))


def _sides(name: str):
    """One row per game the player played, from the player's point of view."""

    def side(color: str) -> Select:
        me, them = (Game.white, Game.black) if color == "w" else (Game.black, Game.white)
        my_elo, their_elo = (Game.white_elo, Game.black_elo) if color == "w" else (Game.black_elo, Game.white_elo)
        win, loss = ("1-0", "0-1") if color == "w" else ("0-1", "1-0")
        return select(
            Game.id.label("game_id"),
            literal(color).label("color"),
            (Game.white_accuracy if color == "w" else Game.black_accuracy).label("accuracy"),
            case((Game.result == win, "win"), (Game.result == loss, "loss"), (Game.result == "1/2-1/2", "draw")).label(
                "outcome"
            ),
            them.label("opponent"),
            my_elo.label("elo"),
            their_elo.label("opponent_elo"),
            me.label("name"),
        ).where(func.lower(me) == name.lower(), _latest_copies())

    return union_all(side("w"), side("b")).subquery("sides")


def _record_columns(sides):
    return (
        func.count().label("games"),
        func.sum(case((sides.c.outcome == "win", 1), else_=0)).label("wins"),
        func.sum(case((sides.c.outcome == "draw", 1), else_=0)).label("draws"),
        func.sum(case((sides.c.outcome == "loss", 1), else_=0)).label("losses"),
        func.avg(sides.c.accuracy).label("average_accuracy"),
    )


def _round(value: float | None) -> float | None:
    return None if value is None else round(float(value), 1)


def _date(played_on: str | None, created_at) -> str:
    if played_on and re.fullmatch(r"\d{4}\.\d{2}\.\d{2}", played_on):
        return played_on.replace(".", "-")
    return created_at.date().isoformat()


@router.get("/{player}", response_model=PlayerStats)
def player_stats(
    player: str = Path(min_length=1, max_length=100), session: Session = Depends(get_session)
) -> PlayerStats:
    sides = _sides(player.strip())

    total = session.execute(select(*_record_columns(sides))).one()
    if not total.games:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No saved games for '{player}' yet.")

    by_color = session.execute(select(sides.c.color, *_record_columns(sides)).group_by(sides.c.color)).all()

    # The player's own moves only.
    my_moves = and_(Move.game_id == sides.c.game_id, Move.color == sides.c.color)
    labels = dict(session.execute(select(Move.label, func.count()).join(sides, my_moves).group_by(Move.label)).all())

    # Grouping happens on plain subquery columns: Postgres refuses to match GROUP BY expressions that carry
    # bound parameters (the phase names and the "Unknown opening" fallback are sent as parameters).
    mine = (
        select(
            Move.game_id,
            Move.accuracy,
            Move.label,
            case(
                (Move.ply <= OPENING_PLIES, "opening"), (Move.ply <= MIDDLEGAME_PLIES, "middlegame"), else_="endgame"
            ).label("phase"),
        )
        .join(sides, my_moves)
        .subquery("mine")
    )
    phase_rows = session.execute(
        select(
            mine.c.phase,
            func.count().label("moves"),
            func.avg(mine.c.accuracy).label("average_accuracy"),
            func.sum(case((mine.c.label == "inaccuracy", 1), else_=0)).label("inaccuracies"),
            func.sum(case((mine.c.label == "mistake", 1), else_=0)).label("mistakes"),
            func.sum(case((mine.c.label == "blunder", 1), else_=0)).label("blunders"),
        ).group_by(mine.c.phase)
    ).all()
    phases = {row.phase: row for row in phase_rows}

    # Errors per game first, so that joining moves does not repeat a game's accuracy and result.
    errors = (
        select(
            mine.c.game_id,
            func.sum(case((mine.c.label == "mistake", 1), else_=0)).label("mistakes"),
            func.sum(case((mine.c.label == "blunder", 1), else_=0)).label("blunders"),
        )
        .group_by(mine.c.game_id)
        .subquery("errors")
    )
    per_game = (
        select(
            sides.c.accuracy,
            sides.c.outcome,
            Game.opening_eco.label("eco"),
            func.coalesce(Game.opening_name, "Unknown opening").label("name"),
            func.coalesce(errors.c.mistakes, 0).label("mistakes"),
            func.coalesce(errors.c.blunders, 0).label("blunders"),
        )
        .select_from(sides)
        .join(Game, Game.id == sides.c.game_id)
        .outerjoin(errors, errors.c.game_id == sides.c.game_id)
        .subquery("per_game")
    )
    openings = session.execute(
        select(
            func.max(per_game.c.eco).label("eco"),
            per_game.c.name,
            func.count().label("games"),
            func.avg(
                case((per_game.c.outcome == "win", 1.0), (per_game.c.outcome == "draw", 0.5), else_=0.0)
            ).label("score"),
            func.avg(per_game.c.accuracy).label("average_accuracy"),
            func.sum(per_game.c.mistakes).label("mistakes"),
            func.sum(per_game.c.blunders).label("blunders"),
        )
        .group_by(per_game.c.name)
        .order_by(func.count().desc(), per_game.c.name)
        .limit(TOP_OPENINGS)
    ).all()

    games = session.execute(
        select(sides, Game.slug, Game.played_on, Game.created_at, Game.opening_name, Game.ply_count, Game.source_url)
        .join(Game, Game.id == sides.c.game_id)
        .order_by(Game.created_at.desc(), Game.id.desc())
        .limit(MAX_GAMES)
    ).all()
    points = sorted(
        (
            GamePoint(
                slug=g.slug,
                date=_date(g.played_on, g.created_at),
                color=g.color,
                accuracy=_round(g.accuracy),
                outcome=g.outcome,
                opponent=g.opponent,
                elo=g.elo,
                opponent_elo=g.opponent_elo,
                opening=g.opening_name,
                plies=g.ply_count,
                source_url=g.source_url,
            )
            for g in games
        ),
        key=lambda p: p.date,
    )

    # Show the name the way it is most often written in the saved games.
    names = session.execute(select(sides.c.name, func.count()).group_by(sides.c.name).order_by(func.count().desc())).all()

    def record(row) -> dict:
        return {
            "games": row.games,
            "wins": row.wins or 0,
            "draws": row.draws or 0,
            "losses": row.losses or 0,
            "average_accuracy": _round(row.average_accuracy),
        }

    return PlayerStats(
        player=names[0][0],
        record=Record(**record(total)),
        by_color=[ColorRecord(color=row.color, **record(row)) for row in sorted(by_color, key=lambda r: r.color != "w")],
        labels=labels,
        phases=[
            PhaseStats(
                phase=name,
                moves=phases[name].moves,
                average_accuracy=_round(phases[name].average_accuracy),
                inaccuracies=phases[name].inaccuracies,
                mistakes=phases[name].mistakes,
                blunders=phases[name].blunders,
            )
            if name in phases
            else PhaseStats(phase=name, moves=0, average_accuracy=None, inaccuracies=0, mistakes=0, blunders=0)
            for name in ("opening", "middlegame", "endgame")
        ],
        openings=[
            OpeningStats(
                eco=o.eco,
                name=o.name,
                games=o.games,
                score=round(float(o.score), 3),
                average_accuracy=_round(o.average_accuracy),
                mistakes=o.mistakes,
                blunders=o.blunders,
            )
            for o in openings
        ],
        games=points,
    )
