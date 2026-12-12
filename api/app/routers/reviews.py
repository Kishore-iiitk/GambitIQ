import io
import logging
import secrets

import chess.pgn
from fastapi import APIRouter, Depends, HTTPException, Path, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..db import get_session
from ..models import Game, Move
from ..schemas import Accuracy, MoveReview, Opening, ReviewCreate, ReviewCreated, ReviewOut

router = APIRouter(prefix="/reviews", tags=["reviews"])

# python-chess logs illegal moves itself; we report them through `game.errors` instead.
logging.getLogger("chess.pgn").setLevel(logging.CRITICAL)

SLUG_PATTERN = r"^[A-Za-z0-9_-]{6,16}$"


def _clean(value: str | None, limit: int) -> str | None:
    if not value or value in {"?", "*"} or value.startswith("????"):
        return None
    return value[:limit]


def _elo(value: str | None) -> int | None:
    return int(value) if value and value.isdigit() else None


def _parse_pgn(pgn: str) -> tuple[chess.pgn.Game, list[chess.Move]]:
    game = chess.pgn.read_game(io.StringIO(pgn))
    if game is None or game.errors:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The PGN could not be read.")
    moves = list(game.mainline_moves())
    if not moves:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The PGN has no moves.")
    return game, moves


@router.post("", response_model=ReviewCreated, status_code=status.HTTP_201_CREATED)
def create_review(body: ReviewCreate, response: Response, session: Session = Depends(get_session)) -> ReviewCreated:
    # Saving the same online game again at the same depth returns the existing link instead of a copy.
    if body.source_url:
        existing = session.scalar(
            select(Game.slug)
            .where(Game.source_url == body.source_url, Game.depth == body.depth)
            .order_by(Game.id.desc())
            .limit(1)
        )
        if existing:
            response.status_code = status.HTTP_200_OK
            return ReviewCreated(slug=existing)

    pgn_game, pgn_moves = _parse_pgn(body.pgn)
    n = len(pgn_moves)
    if len(body.analysis) != n + 1 or len(body.moves) != n:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Expected {n + 1} analysed positions and {n} move reviews for a {n}-move game.",
        )
    if [m.ply for m in body.moves] != list(range(1, n + 1)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Move reviews must cover plies 1..n in order.")

    # Replay the game to get SAN and colours from the PGN itself rather than trusting the client.
    board = pgn_game.board()
    rows: list[Move] = []
    for move, review in zip(pgn_moves, body.moves, strict=True):
        rows.append(
            Move(
                ply=review.ply,
                color="w" if board.turn == chess.WHITE else "b",
                san=board.san(move),
                uci=move.uci(),
                label=review.label,
                win_before=review.win_before,
                win_after=review.win_after,
                loss=review.loss,
                accuracy=review.accuracy,
                best_move=review.best_move,
            )
        )
        board.push(move)

    headers = pgn_game.headers
    game = Game(
        source=body.source,
        source_url=body.source_url,
        pgn=body.pgn,
        white=_clean(headers.get("White"), 100),
        black=_clean(headers.get("Black"), 100),
        white_elo=_elo(headers.get("WhiteElo")),
        black_elo=_elo(headers.get("BlackElo")),
        result=_clean(headers.get("Result"), 8),
        event=_clean(headers.get("Event"), 200),
        played_on=_clean(headers.get("Date") or headers.get("UTCDate"), 10),
        opening_eco=body.opening.eco if body.opening else None,
        opening_name=body.opening.name if body.opening else None,
        engine=body.engine,
        depth=body.depth,
        ply_count=n,
        white_accuracy=body.accuracy.white,
        black_accuracy=body.accuracy.black,
        analysis=[p.model_dump(by_alias=True) for p in body.analysis],
        moves=rows,
    )

    for _ in range(5):  # a collision among 48-bit random slugs is very unlikely, but retry anyway
        game.slug = secrets.token_urlsafe(6)
        session.add(game)
        try:
            session.commit()
            return ReviewCreated(slug=game.slug)
        except IntegrityError:
            session.rollback()
    raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Could not create a unique link. Try again.")


@router.get("/{slug}", response_model=ReviewOut)
def get_review(
    slug: str = Path(pattern=SLUG_PATTERN), session: Session = Depends(get_session)
) -> ReviewOut:
    game = session.scalar(select(Game).where(Game.slug == slug).options(selectinload(Game.moves)))
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found.")
    return ReviewOut(
        slug=game.slug,
        created_at=game.created_at,
        pgn=game.pgn,
        source=game.source,
        source_url=game.source_url,
        engine=game.engine,
        depth=game.depth,
        analysis=game.analysis,
        moves=[
            MoveReview(
                ply=m.ply,
                label=m.label,
                win_before=m.win_before,
                win_after=m.win_after,
                loss=m.loss,
                accuracy=m.accuracy,
                best_move=m.best_move,
            )
            for m in game.moves
        ],
        accuracy=Accuracy(white=game.white_accuracy, black=game.black_accuracy),
        opening=Opening(eco=game.opening_eco, name=game.opening_name) if game.opening_eco and game.opening_name else None,
    )
