import httpx
from fastapi import APIRouter, HTTPException, Path, Query, Request, status

from ..importers import PlayerNotFound, UpstreamUnavailable, fetch_chesscom, fetch_lichess
from ..schemas import ImportedGame, Platform

router = APIRouter(prefix="/import", tags=["import"])

FETCHERS = {"lichess": fetch_lichess, "chesscom": fetch_chesscom}


@router.get("/{platform}/{username}", response_model=list[ImportedGame])
def recent_games(
    request: Request,
    platform: Platform,
    username: str = Path(pattern=r"^[A-Za-z0-9_-]{2,30}$"),
    limit: int = Query(default=20, ge=1, le=50, alias="max"),
) -> list[ImportedGame]:
    """The player's most recent standard games, newest first."""
    client: httpx.Client = request.app.state.http
    try:
        return FETCHERS[platform](client, username, limit)
    except PlayerNotFound as err:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(err)) from err
    except UpstreamUnavailable as err:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(err)) from err
    except httpx.HTTPError as err:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Could not reach {platform}.") from err
