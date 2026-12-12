"""Calibrate GambitIQ's game accuracy against Chess.com's.

Input: data/analysed-*.jsonl from web/scripts/analyse-games.mts (each game analysed exactly as the
web app does, plus Chess.com's own accuracy for both players).

Steps
1. Parity: re-implement the app's current accuracy (Lichess method) and check it matches the app.
2. Baseline error of the current method against Chess.com.
3. Fit candidate models, scored with 5-fold cross-validation grouped by game.
4. Save the chosen parameters (results.json) and figures for the write-up.

    python fit.py
"""

from __future__ import annotations

import glob
import json
import math
from dataclasses import dataclass
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.optimize import minimize
from sklearn.model_selection import GroupKFold

HERE = Path(__file__).parent
LICHESS_K = 0.00368208


# ---------------------------------------------------------------- data


@dataclass
class Side:
    game: int  # index of the game, for grouped cross-validation
    color: str
    rating: int
    time_class: str
    target: float  # Chess.com accuracy
    app: float  # accuracy the app showed when the game was analysed
    app_model: dict | None  # the app's calibrated parameters then, or None for the old Lichess method
    before: np.ndarray  # mover's win% before each of their moves (Lichess curve)
    after: np.ndarray
    book: np.ndarray  # bool per move
    white_wins: np.ndarray  # whole game, for the Lichess volatility weights
    first_mover: str


def load() -> list[Side]:
    sides: list[Side] = []
    files = sorted(glob.glob(str(HERE / "data" / "analysed-*.jsonl")))
    seen = set()
    for f in files:
        for line in open(f, encoding="utf-8"):
            r = json.loads(line)
            if r["url"] in seen:
                continue
            seen.add(r["url"])
            g = len(seen) - 1
            rv = r["review"]
            ww = np.array(rv["whiteWins"], dtype=float)
            moves = rv["moves"]
            first = moves[0]["color"]
            for color, key in (("w", "white"), ("b", "black")):
                idx = [i for i, m in enumerate(moves) if m["color"] == color]
                if not idx or rv["accuracy"][key] is None:
                    continue
                wb = ww[idx]
                wa = ww[[i + 1 for i in idx]]
                if color == "b":
                    wb, wa = 100 - wb, 100 - wa
                sides.append(
                    Side(
                        game=g,
                        color=color,
                        rating=r[f"{key}_rating"],
                        time_class=r["time_class"],
                        target=r[f"accuracy_{key}"],
                        app=rv["accuracy"][key],
                        app_model=rv.get("accuracyModel"),
                        before=wb,
                        after=wa,
                        book=np.array([moves[i]["label"] == "book" for i in idx]),
                        white_wins=ww,
                        first_mover=first,
                    )
                )
    return sides


# ---------------------------------------------------------------- current method (Lichess)


def lichess_move_accuracy(before: np.ndarray, after: np.ndarray) -> np.ndarray:
    drop = np.maximum(0, before - after)
    raw = 103.1668100711649 * np.exp(-0.04354415386753951 * drop) - 3.166924740191411 + 1
    return np.where(after >= before, 100.0, np.clip(raw, 0, 100))


def lichess_game_accuracy(s: Side) -> float:
    ww = s.white_wins
    moves = len(ww) - 1
    window = max(2, min(8, moves // 10))
    windows = [ww[:window]] * max(0, min(window, len(ww)) - 2)
    windows += [ww[i : i + window] for i in range(len(ww) - window + 1)]
    weights = np.array([max(0.5, min(12, np.std(w))) for w in windows])
    is_mine = np.array([((i % 2 == 0) == (s.first_mover == "w")) == (s.color == "w") for i in range(moves)])
    acc = lichess_move_accuracy(s.before, s.after)
    w = weights[:moves][is_mine]
    weighted = float(np.sum(acc * w) / np.sum(w))
    harmonic = float(len(acc) / np.sum(1 / np.maximum(1, acc)))
    return (weighted + harmonic) / 2


# ---------------------------------------------------------------- candidate model


def to_cp(win: np.ndarray) -> np.ndarray:
    """Invert the Lichess curve back to centipawns (mates map to ±3000)."""
    x = np.clip((win - 50) / 50, -0.99999, 0.99999)
    return np.clip(np.log((1 + x) / (1 - x)) / LICHESS_K, -3000, 3000)


def win(cp: np.ndarray, slope: float) -> np.ndarray:
    return 100 / (1 + np.exp(-slope * cp))


def power_mean(x: np.ndarray, q: float) -> float:
    x = np.maximum(1.0, x)
    if abs(q) < 1e-6:
        return float(np.exp(np.mean(np.log(x))))
    return float(np.mean(x**q) ** (1 / q))


@dataclass
class Params:
    slope: float  # win% curve steepness per centipawn
    decay: float  # how fast per-move accuracy falls with lost win%
    q: float  # power mean exponent: 1 = average, -1 = harmonic
    rating_decay: float = 0.0  # decay change per 1000 rating points above 1500

    @staticmethod
    def from_vector(v, rated: bool) -> "Params":
        return Params(math.exp(v[0]), math.exp(v[1]), v[2], v[3] if rated else 0.0)

    def vector(self, rated: bool):
        v = [math.log(self.slope), math.log(self.decay), self.q]
        return v + [self.rating_decay] if rated else v


def model_accuracy(s: Side, p: Params, rating: float | None = None) -> float:
    before = win(to_cp(s.before), p.slope)
    after = win(to_cp(s.after), p.slope)
    loss = np.maximum(0, before - after)
    decay = p.decay * math.exp(p.rating_decay * ((rating if rating is not None else s.rating) - 1500) / 1000)
    acc = 100 * np.exp(-decay * loss)
    return power_mean(acc, p.q)


def fit(sides: list[Side], rated: bool, start: Params) -> Params:
    y = np.array([s.target for s in sides])

    def objective(v):
        p = Params.from_vector(v, rated)
        pred = np.array([model_accuracy(s, p) for s in sides])
        return float(np.mean(np.abs(pred - y)))

    best = minimize(objective, start.vector(rated), method="Nelder-Mead", options={"maxiter": 3000, "xatol": 1e-4, "fatol": 1e-4})
    return Params.from_vector(best.x, rated)


def fit_linear(x: np.ndarray, y: np.ndarray) -> tuple[float, float]:
    b, a = np.polyfit(x, y, 1)
    return a, b


# ---------------------------------------------------------------- evaluation


def metrics(pred: np.ndarray, y: np.ndarray) -> dict:
    err = pred - y
    return {
        "mae": round(float(np.mean(np.abs(err))), 2),
        "rmse": round(float(np.sqrt(np.mean(err**2))), 2),
        "bias": round(float(np.mean(err)), 2),
        "r": round(float(np.corrcoef(pred, y)[0, 1]), 3),
        "within_5": round(float(np.mean(np.abs(err) <= 5)), 3),
    }


def cross_validate(sides: list[Side], make_predictor, folds: int = 5) -> np.ndarray:
    groups = np.array([s.game for s in sides])
    pred = np.zeros(len(sides))
    for train, test in GroupKFold(n_splits=folds).split(sides, groups=groups):
        predict = make_predictor([sides[i] for i in train])
        for i in test:
            pred[i] = predict(sides[i])
    return pred


def main() -> None:
    sides = load()
    games = len({s.game for s in sides})
    print(f"{games} games, {len(sides)} player-sides")
    y = np.array([s.target for s in sides])
    app = np.array([s.app for s in sides])

    # 1. Parity with the web app, using whichever formula the app had when the data was made.
    def app_formula(s: Side) -> float:
        if s.app_model is None:
            return lichess_game_accuracy(s)
        m = s.app_model
        return model_accuracy(s, Params(m["slope"], m["decay"], m["q"]))

    parity = float(np.max(np.abs(np.array([app_formula(s) for s in sides]) - app)))
    print(f"parity with the app: max difference {parity:.2e}")
    assert parity < 1e-6, "Python re-implementation drifted from the app"

    results: dict = {"games": games, "sides": len(sides)}

    # 2. Baseline: the Lichess method the app used before calibration.
    app = np.array([lichess_game_accuracy(s) for s in sides])
    results["current (Lichess method)"] = metrics(app, y)

    # 3. Candidates, cross-validated.
    def linear(train):
        a, b = fit_linear(np.array([s.app for s in train]), np.array([s.target for s in train]))
        return lambda s: a + b * s.app

    start = Params(slope=LICHESS_K, decay=0.05, q=0.0)

    def power(train):
        p = fit(train, rated=False, start=start)
        return lambda s: model_accuracy(s, p)

    def power_rated(train):
        p = fit(train, rated=True, start=start)
        return lambda s: model_accuracy(s, p)

    candidates = {"linear rescale of current": linear, "power mean": power, "power mean + rating": power_rated}
    cv_preds = {}
    for name, make in candidates.items():
        cv_preds[name] = cross_validate(sides, make)
        results[name] = metrics(cv_preds[name], y)
        print(name, results[name])
    print("current (Lichess method)", results["current (Lichess method)"])

    # 4. Final fit on all data for the model that ships (no rating input: the app can't always know it).
    final = fit(sides, rated=False, start=start)
    results["chosen"] = {
        "model": "power mean",
        "slope": final.slope,
        "decay": final.decay,
        "q": final.q,
    }
    rated = fit(sides, rated=True, start=start)
    results["power mean + rating (full fit)"] = {"slope": rated.slope, "decay": rated.decay, "q": rated.q, "rating_decay": rated.rating_decay}

    # Error by rating band and time control for the chosen model (cross-validated predictions).
    pred = cv_preds["power mean"]
    bands = [(0, 700), (700, 1100), (1100, 1500), (1500, 1900), (1900, 2300), (2300, 4000)]
    results["by rating"] = {}
    for lo, hi in bands:
        m = np.array([lo <= s.rating < hi for s in sides])
        if m.sum():
            results["by rating"][f"{lo}-{hi}"] = {"n": int(m.sum()), "current": metrics(app[m], y[m])["mae"], "chosen": metrics(pred[m], y[m])["mae"]}
    results["by time control"] = {}
    for tc in sorted({s.time_class for s in sides}):
        m = np.array([s.time_class == tc for s in sides])
        results["by time control"][tc] = {"n": int(m.sum()), "current": metrics(app[m], y[m])["mae"], "chosen": metrics(pred[m], y[m])["mae"]}

    (HERE / "results.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(results, indent=2))

    # Figures.
    fig_dir = HERE / "figures"
    fig_dir.mkdir(exist_ok=True)
    fig, axes = plt.subplots(1, 2, figsize=(11, 5), sharex=True, sharey=True)
    for ax, (title, p) in zip(axes, [("Current (Lichess method)", app), ("Calibrated (cross-validated)", pred)]):
        ax.scatter(y, p, s=8, alpha=0.5, color="#0ea5e9")
        ax.plot([0, 100], [0, 100], color="#a1a1aa", lw=1)
        m = metrics(p, y)
        ax.set_title(f"{title}\nMAE {m['mae']} · bias {m['bias']:+} · r {m['r']}")
        ax.set_xlabel("Chess.com accuracy")
        ax.set_xlim(0, 100)
        ax.set_ylim(0, 100)
    axes[0].set_ylabel("GambitIQ accuracy")
    fig.tight_layout()
    fig.savefig(fig_dir / "accuracy-vs-chesscom.png", dpi=120)

    fig, ax = plt.subplots(figsize=(7, 4))
    ratings = np.array([s.rating for s in sides])
    ax.scatter(ratings, app - y, s=8, alpha=0.4, label="current", color="#f59e0b")
    ax.scatter(ratings, pred - y, s=8, alpha=0.4, label="calibrated", color="#0ea5e9")
    ax.axhline(0, color="#a1a1aa", lw=1)
    ax.set_xlabel("Player rating (Chess.com)")
    ax.set_ylabel("GambitIQ − Chess.com")
    ax.legend()
    fig.tight_layout()
    fig.savefig(fig_dir / "error-by-rating.png", dpi=120)


if __name__ == "__main__":
    main()
