"""Offline D02 arithmetic for one level. Never issues an acceptance decision."""
import json
import math
import re
import sys
from urllib.parse import urlsplit


def template():
    cold = dict(cleared=None, restarted=None, uncached=None, responded=None,
                firstPresentMs=None, physicsAndAssetsMs=None, inputMs=None, traceSha256="")
    return dict(level="lab@1", packageSha256="", device="REDMI Note 14", android="",
                browser="", gateway="", url="", downMbps=10, rttMs=80, networkSha256="",
                tool="", script="M0-BALL-01", framesSha256="", cold=[cold.copy() for _ in range(3)],
                segments=[dict(startUs=None, endUs=None, presentUs=[])])


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(x):
    return type(x) in (int, float) and math.isfinite(x) and x >= 0


def calculate(data):
    require(isinstance(data, dict), "需提交单关对象")
    for key in ("level", "device", "android", "browser", "gateway", "tool", "script", "url"):
        require(isinstance(data.get(key), str) and data[key].strip(), "缺少 " + key)
    url = urlsplit(data["url"])
    require(url.scheme == "https" and url.hostname and url.username is None
            and url.port != 0 and not any(ch.isspace() for ch in data["url"]), "需有效且无凭据的 HTTPS 地址")
    require(data.get("downMbps") == 10 and data.get("rttMs") == 80, "需核对 10 Mbps 和 80 ms")
    seen = set()

    def raw(value):
        require(isinstance(value, str) and re.fullmatch("[0-9a-f]{64}", value)
                and value not in seen, "缺少或重复使用原件摘要")
        seen.add(value)

    for key in ("packageSha256", "networkSha256", "framesSha256"):
        raw(data.get(key))
    cold = data.get("cold")
    require(isinstance(cold, list) and len(cold) == 3, "需保留三次冷启")
    samples = []
    failed = []
    for i, row in enumerate(cold, 1):
        require(isinstance(row, dict), "冷启记录格式错误")
        raw(row.get("traceSha256"))
        require(all(row.get(k) is True for k in ("cleared", "restarted", "uncached")),
                f"第 {i} 次冷缓存条件未确认")
        require(type(row.get("responded")) is bool, f"第 {i} 次未核对响应")
        if not row["responded"]:
            failed.append(i)
        values = [row.get(k) for k in ("firstPresentMs", "physicsAndAssetsMs", "inputMs")]
        if not row["responded"] and None in values:
            samples.append(None)
        else:
            require(all(number(x) for x in values) and values[0] > 0, f"第 {i} 次时间无效")
            samples.append(max(values))
    median = None if None in samples else sorted(samples)[1]
    segments = data.get("segments")
    require(isinstance(segments, list) and segments, "缺少交互区间")
    duration = frames = 0
    last = -1
    gaps = []
    for segment in segments:
        require(isinstance(segment, dict), "区间格式错误")
        a, b, ts = (segment.get(k) for k in ("startUs", "endUs", "presentUs"))
        require(type(a) is type(b) is int and 0 <= a < b and a >= last, "区间重叠或无效")
        require(isinstance(ts, list) and all(type(t) is int and a <= t < b for t in ts),
                "呈现时间须为区间内整数微秒")
        if not ts:
            raw(segment.get("stallSha256"))
        delta = [y - x for x, y in zip(ts, ts[1:])]
        require(all(d > 0 for d in delta), "呈现时间重复或乱序")
        gaps.extend(delta)
        duration += b - a
        frames += len(ts)
        last = b
    require(duration >= 30_000_000, "交互不足 30 秒")
    require(gaps or frames * 1_000_000 < duration * 30, "缺少可计算 P95 的同段帧间隔")
    return dict(level=data["level"], coldMs=samples, noResponse=failed, medianMs=median,
                seconds=duration / 1e6, frames=frames, fps=frames * 1e6 / duration,
                gapP95Ms=sorted(gaps)[math.ceil(.95 * len(gaps)) - 1] / 1000 if gaps else None,
                coldThreshold=not failed and median is not None and median <= 5000,
                fpsThreshold=frames * 1_000_000 >= duration * 30,
                scope="仅复算，原件、设备、限速、交互和签收须另验")


def main(args):
    if args == ["--template"]:
        print(json.dumps(template(), indent=2))
        return 0
    if len(args) != 1:
        sys.exit("m0_performance.py <record.json> | --template")
    try:
        with open(args[0], encoding="utf-8-sig") as handle:
            result = calculate(json.load(handle))
    except (OSError, ValueError, OverflowError) as exc:
        print("阻塞", exc, file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["coldThreshold"] and result["fpsThreshold"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
