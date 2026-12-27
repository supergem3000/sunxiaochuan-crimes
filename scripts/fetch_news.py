"""Python 3.10+ | run once | no credentials or third-party dependencies."""
import json, os, sys, tempfile, time
from datetime import datetime, timezone, timedelta

from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen
from urllib.parse import urlsplit


TZ = timezone(timedelta(hours=8))
ROOT = Path(__file__).resolve().parents[1] / "data" / "news"
BAIDU = "https://top.baidu.com/board?tab=realtime"


def download(url):
    for n in range(3):
        try:
            with urlopen(url,timeout=15) as r:
                return r.read(5_000_000)
        except OSError as e:
            if n==2 or (isinstance(e,HTTPError) and e.code<500):
                raise
            time.sleep(2**n)

def baidu(raw):
    text=raw.decode("utf-8")
    _,marker,tail=text.partition("<!--s-data:")
    if not marker:
        raise ValueError("未找到榜单，可能是验证页或版式变更")
    d=json.JSONDecoder().raw_decode(tail.lstrip())[0]["data"]
    if d.get("curBoardName")!="热搜榜":
        raise ValueError("当前不是实时热搜榜")
    rows=[]
    ranks=[]
    for item in d["cards"][0]["content"]:
        if item.get("isTop") in (True, "1", "true"):
            continue
        ranks.append(int(item["index"])+1)
        title=item["word"].strip()
        url=item["url"]
        if not title or urlsplit(url).hostname!="www.baidu.com":
            raise ValueError("无效话题或链接")
        rows.append(dict(title=title, summary=item.get("desc") or "", url=url))
    if ranks != list(range(1, 51)):
        raise ValueError("榜单不全或排名异常，保留原数据")
    return rows

def save(path,content):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as tmp:
        tmp.write(content)
    try:
        os.replace(tmp.name,path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def collect(rows, now, root=ROOT):
    """按北京时间的自然日去重。仅首次收录时写入，重复项不续期。"""
    now = now.astimezone(TZ)
    today = now.date()
    seen = set()
    records = []
    for offset in range(3):
        day = today - timedelta(days=offset)
        path = root / f"{day}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            raise ValueError(f"{path} 应为 JSON 数组")
        for item in data:
            if (not isinstance(item, dict) or set(item) != {"title", "summary", "url", "time"}
                    or not all(isinstance(v, str) for v in item.values())):
                raise ValueError(f"{path} 字段异常，已停止写入")
            seen.add(item["title"])
        if offset == 0:
            records = data

    before = len(records)
    stamp = now.strftime("%Y-%m-%d %H:%M:%S")
    for row in rows:
        title = row["title"].strip()
        if not title or title in seen:
            continue
        records.append(dict(title=title, summary=row.get("summary") or "",
                            url=row["url"], time=stamp))
        seen.add(title)
    added = len(records) - before
    if added:
        content = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
        save(root / f"{today}.json", content.encode("utf-8"))
    return added, len(records)


def run():
    try:
        rows = baidu(download(BAIDU))
        now = datetime.now(TZ)
        added, total = collect(rows, now)
        print(f"{now:%Y-%m-%d %H:%M:%S} 北京时间，抓取 {len(rows)}，"
              f"跳过 {len(rows)-added}，新增 {added}，今日累计 {total}")
        return 0
    except Exception as exc:
        print("百度采集或保存失败:", exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(run())
