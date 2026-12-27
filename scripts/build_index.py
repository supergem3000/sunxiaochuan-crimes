"""Build data/manifest.json from data/crimes/*.json for the 《川罪录》 page."""
import json
import re
import sys
from datetime import datetime
from pathlib import Path

from fetch_news import TZ, save

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RECENT_LIMIT = 150


def build_manifest(data_dir: Path = DATA_DIR) -> dict:
    crimes_dir = data_dir / "crimes"
    day_files = (
        sorted(
            (p for p in crimes_dir.glob("*.json") if DATE_RE.match(p.stem)),
            key=lambda p: p.stem,
            reverse=True,
        )
        if crimes_dir.exists()
        else []
    )

    days = []
    recent_crimes = []
    total = 0

    for path in day_files:
        rows = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(rows, list) or not rows:
            continue
        day = path.stem
        total += len(rows)
        days.append({"date": day, "count": len(rows)})
        for idx in range(len(rows) - 1, -1, -1):
            if len(recent_crimes) < RECENT_LIMIT:
                item = rows[idx]
                recent_crimes.append(
                    {
                        "date": day,
                        "title": item.get("title", ""),
                        "summary": item.get("summary", ""),
                        "url": item.get("url", ""),
                        "time": item.get("time", ""),
                        "crime": item.get("crime", ""),
                    }
                )

    for i, item in enumerate(recent_crimes):
        item["no"] = total - i

    latest_time = max((c["time"] for c in recent_crimes if c["time"]), default="")
    return {
        "updated_at": latest_time or datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S"),
        "total": total,
        "days": days,
        "recent_crimes": recent_crimes,
    }


def main() -> int:
    manifest = build_manifest()
    out = DATA_DIR / "manifest.json"
    save(out, (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    print(f"已生成 {out.name}：{len(manifest['days'])} 天，{manifest['total']} 条罪证")
    return 0


if __name__ == "__main__":
    sys.exit(main())
