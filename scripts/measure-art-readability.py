"""Bridge two real EmberQuay site captures to diagnostic outline measurements; no CS2 scoring."""

import argparse
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import re
import uuid

import numpy as np
from PIL import Image


SITES = {"harbor": ("old-harbor-arcade", "lane"), "cyber": ("night-tide-market", "facade")}
RADIUS, MIN_EDGES = 2, 32
TARGET = "bot-1"
BRIDGE = "ember-art-site-readability/v1"
STATUSES = {"pilot-recorded", "pilot-with-gaps"}
LIMITATIONS = [
    "One authored inspection viewpoint and one deliberately placed bot per map; not gameplay, motion, or full coverage.",
    "The ID pass covers supported opaque, depth-writing geometry. Transparent/custom draws, reflections, shadows, and unsupported occluders can disagree with the RGB frame.",
    "PGM 0 means not attributed to bot-1 by the ID pass, not certified unoccluded background. PGM 2 is never inferred; occlusion is unknown.",
    "PNG bytes are checked against the supplied indices. Codebook/index hashes and differing capture IDs do not authenticate independently acquired sources or their permission for formal use.",
    "Project-side pilot artifacts only. No CS2 reference, coverage, or formal acceptance is created.",
]
LUT = np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
                for x in (i / 255 for i in range(256))], dtype=np.float64)


class Blocked(ValueError):
    pass


def need(ok, reason):
    if not ok:
        raise Blocked(reason)


def digest(raw):
    return sha256(raw).hexdigest()


def json_bytes(data):
    return (json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()


def ref(path, data):
    return {"path": path, "sha256": digest(data)}


def finite(n):
    return type(n) in (int, float) and math.isfinite(n)


class Capture:
    def __init__(self, root, name):
        self.root = root.resolve()
        self.name = name
        self.files = {}
        self.index = self.read_json("capture-index.json")
        i = self.index
        need(i.get("schema") == "ember-art-capture-index/v1" and i.get("scope") == "pilot" and i.get("shard") == "site",
             "expected a pilot --shard site capture-index.json")
        need(i.get("status") in STATUSES and i.get("manifestComplete") is True,
             "run did not finish recording both requested site manifests")
        self.maps = i.get("maps", {})
        need(isinstance(self.maps, dict) and set(self.maps) == set(SITES) and i.get("requestedMaps") == list(SITES),
             "site root must contain both harbor and cyber")
        self.run = i.get("run", {})
        self.capture_id = self.run.get("captureId")
        try:
            need(str(uuid.UUID(self.capture_id)) == self.capture_id, "noncanonical run.captureId")
        except (TypeError, ValueError, AttributeError) as error:
            raise Blocked("missing or invalid run.captureId; recapture with the current collector") from error
        commit = self.run.get("gitCommit", "")
        hashes = self.run.get("sourceHashes")
        self.viewport = self.run.get("viewport")
        need(isinstance(commit, str) and re.fullmatch(r"[0-9a-f]{40}", commit), "invalid gitCommit")
        need(isinstance(hashes, dict) and hashes and all(v is None or isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v) for v in hashes.values()),
             "missing or invalid sourceHashes ledger")
        # Collector hashes JSON.stringify(sourceHashes), keeping Git's enumerated key order.
        ledger = json.dumps(hashes, ensure_ascii=False, separators=(",", ":")).encode()
        need(self.run.get("sourceSha256") == digest(ledger), "sourceSha256 disagrees with recorded sourceHashes")
        need(isinstance(self.viewport, list) and len(self.viewport) == 2 and
             all(type(x) is int and 1 <= x <= limit for x, limit in zip(self.viewport, (1600, 900))), "invalid run viewport")
        need(self.run.get("hertz") == 120 and type(self.run.get("seedUnsigned")) is int and
             0 <= self.run["seedUnsigned"] <= 0xFFFFFFFF and self.run.get("dpr") == 1,
             "invalid native step rate, seed or DPR")

    def read(self, rel):
        if rel not in self.files:
            source = (self.root / rel).resolve()
            need(source.is_relative_to(self.root) and source.is_file(), f"{rel}: missing or outside capture root")
            need(0 < source.stat().st_size <= 32 * 1024 * 1024, f"{rel}: empty or exceeds 32 MiB")
            self.files[rel] = source.read_bytes()
        return self.files[rel]

    def read_json(self, rel):
        data = json.loads(self.read(rel))
        need(isinstance(data, dict), f"{rel}: expected JSON object")
        return data

    def png(self, link, rel):
        need(isinstance(link, dict) and link.get("path") == rel, f"expected source PNG at {rel}")
        raw = self.read(rel)
        need(link.get("sha256") == digest(raw) and link.get("bytes") == len(raw), f"{rel}: PNG SHA-256 or byte length mismatch")
        with Image.open(BytesIO(raw)) as im:
            need(im.format == "PNG" and im.mode in {"RGB", "RGBA"} and list(im.size) == self.viewport and
                 not getattr(im, "is_animated", False), f"{rel}: expected native non-animated RGB(A) PNG at run viewport")
            im.verify()
        with Image.open(BytesIO(raw)) as im:
            pixels = np.asarray(im)
        need(pixels.shape[2] == 3 or bool(np.all(pixels[:, :, 3] == 255)), f"{rel}: non-opaque PNG cannot be read as canonical RGB")
        return np.ascontiguousarray(pixels[:, :, :3])


@dataclass
class SiteFrame:
    rgb: np.ndarray
    mask: np.ndarray
    tick: int
    camera: dict
    renderer: dict
    gpu: str
    user_agent: str
    target_placement: list
    diagnostic: dict


def outline(rgb, mask):
    """Same 4-neighbour, continuous inside/outside rays and nearest-rank P10 as score-art-audit.mjs."""
    h, w = mask.shape
    r = RADIUS
    if h <= 2 * r or w <= 2 * r:
        return None, 0
    luminance = .2126 * LUT[rgb[:, :, 0]] + .7152 * LUT[rgb[:, :, 1]] + .0722 * LUT[rgb[:, :, 2]]

    def shift(array, dy, dx):
        return array[r + dy:h - r + dy, r + dx:w - r + dx]

    inside = shift(mask, 0, 0) == 1
    pairs = []
    for dy, dx in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        eligible = inside.copy()
        for d in range(1, r + 1):
            eligible &= (shift(mask, dy * d, dx * d) == 0) & (shift(mask, -dy * d, -dx * d) == 1)
        delta = shift(luminance, -dy * r, -dx * r) - shift(luminance, dy * r, dx * r)
        pairs.append(np.abs(delta[eligible]))
    values = np.concatenate(pairs)
    if values.size < MIN_EDGES:
        return None, int(values.size)
    rank = (int(values.size) + 9) // 10 - 1  # ceil(0.10 * N) - 1
    return float(np.partition(values, rank)[rank]), int(values.size)


def read_site(capture, district):
    site, shot = SITES[district]
    index_path, table_path = f"{district}/capture-index.json", f"{district}/id-table.json"
    entry = capture.maps[district]
    need(entry.get("index") == index_path and entry.get("idTable") == table_path and
         entry.get("status") in STATUSES and entry.get("frames") == 1, "unexpected map index, codebook or site frame count")
    index = capture.read_json(index_path)
    need(index.get("schema") == "ember-art-map-capture/v1" and index.get("map") == district and index.get("shard") == "site" and
         index.get("idTable") == table_path and index.get("status") == entry["status"] and index.get("scope") == "pilot",
         "map manifest identity/status disagrees with enclosing root")
    need(index.get("browserErrors") == [] and index.get("networkErrors") == [], "recorded browser or network error")
    need(len(index.get("frames", [])) == 1, "expected exactly one site frame")
    frame = index["frames"][0]
    state, plane, camera, renderer = (frame.get(k, {}) for k in ("state", "worldMask", "camera", "renderer"))
    tick = frame.get("tick")
    width, height = capture.viewport
    need(frame.get("id") == "site" and frame.get("type") == "inspection-site" and frame.get("site") == site and
         frame.get("size") == capture.viewport == state.get("viewport") == [plane.get("width"), plane.get("height")] and
         state.get("district") == district and state.get("quality") == capture.run.get("quality") and
         type(tick) is int and tick > 0 and tick == state.get("seq") and frame.get("stepTicks") == 1,
         "wrong map/site, viewport, quality or frame tick")
    for key, size in (("position", 3), ("quaternion", 4), ("viewMatrix", 16), ("projectionMatrix", 16)):
        vec = camera.get(key)
        need(isinstance(vec, list) and len(vec) == size and all(map(finite, vec)), f"invalid camera {key}")
    need(all(finite(camera.get(key)) for key in ("fovYDegrees", "aspect", "near", "far")) and
         abs(camera["aspect"] - width / height) < 1e-9 and renderer.get("outputColorSpace") == "srgb" and
         finite(renderer.get("exposure")) and finite(renderer.get("toneMapping")), "invalid site camera or renderer color contract")
    inputs = index.get("inputs", [])
    commands = [i for i in inputs if i.get("kind") == "diagnostic-api" and i.get("seq") == tick - 1]
    shots = [i.get("args") for i in commands if i.get("name") == "inspect"]
    placements = [i.get("args") for i in commands if i.get("name") == "target" and i.get("value") is True]
    need(shots == [[shot, False]], f"site evidence does not show the authored {shot} inspection before capture")
    actors = state.get("actors", [])
    need(len(placements) == 1 and isinstance(placements[0], list) and len(placements[0]) == 5 and
         all(map(finite, placements[0][:3])) and placements[0][3:] == [0, 0] and actors and
         actors[0].get("alive") is True and [actors[0].get("x"), actors[0].get("z")] == placements[0][:2],
         "no confirmed target(index=0, stride=0) matching bot-1 state in this frame")
    need(all(isinstance(index.get(k), str) and index[k] for k in ("gpu", "userAgent")), "missing GPU/browser provenance")

    codebook = capture.read_json(table_path)
    need(codebook.get("schema") == "ember-art-id-table/v1" and codebook.get("map") == district, "wrong ID table schema/map")
    entries = codebook.get("entries", [])
    codes = [row.get("code") for row in entries]
    keys = [row.get("key") for row in entries]
    need(all(type(c) is int and 1 <= c <= 0xFFFFFF for c in codes) and len(set(codes)) == len(codes) and
         all(isinstance(k, str) and k for k in keys) and len(set(keys)) == len(keys), "invalid or duplicate ID codebook entries")
    targets = [row for row in entries if row.get("id") == TARGET and row.get("category") == "actor"]
    need(len(targets) <= 1 and (not targets or targets[0]["key"] == f"actor/{TARGET}"), "ambiguous first actor ID")
    rgb = capture.png(frame.get("rgb"), f"{district}/site.rgb.png")
    id_rgb = capture.png(plane.get("image"), f"{district}/site.world-id.png").astype(np.uint32)
    ids = id_rgb[:, :, 0] | (id_rgb[:, :, 1] << 8) | (id_rgb[:, :, 2] << 16)
    actual_ids, counts = np.unique(ids, return_counts=True)
    actual = {int(c): int(n) for c, n in zip(actual_ids, counts) if c}
    visible = plane.get("visible", [])
    recorded = {v.get("code"): v.get("pixels") for v in visible}
    need(len(visible) == len(recorded) and actual == recorded and set(actual) == set(codes),
         "emitted ID raster disagrees with indexed visible-pixel counts or codebook")
    code = targets[0]["code"] if targets else None
    mask = (ids == code).astype(np.uint8) if code is not None else np.zeros(ids.shape, dtype=np.uint8)
    ys, xs = np.nonzero(mask)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if ys.size else None
    if code is not None:
        expected = next(v for v in visible if v["code"] == code)
        need(expected.get("bounds") == bbox, "bot-1 ID bounding box disagrees with indexed bounds")
    p10, n = outline(rgb, mask)
    reasons = []
    if not ys.size:
        reasons.append("placed bot-1 has zero emitted ID pixels; other actors are not substituted")
    elif p10 is None:
        reasons.append(f"only {n} eligible edge pairs; minimum is {MIN_EDGES}")
    diagnostic = {"status": "blocked" if reasons else "measured", "reasons": reasons, "targetCode": code,
                  "visiblePixels": int(ys.size), "heightPx": bbox[3] - bbox[1] + 1 if bbox else None, "boundsPx": bbox,
                  "p10": p10, "edgePairs": n, "tick": tick,
                  "excludedDrawsByReason": dict(Counter(e["reason"] for e in plane.get("exclusions", [])))}
    return SiteFrame(rgb, mask, tick, camera, renderer, index["gpu"], index["userAgent"], placements[0], diagnostic)


def replay(a, b):
    delta = np.abs(a.rgb.astype(np.int16) - b.rgb)
    p10_a, p10_b = a.diagnostic["p10"], b.diagnostic["p10"]
    return {"rgbMaxChannelDelta": int(delta.max()), "rgbMeanChannelDelta": float(delta.mean()),
            "maskChangedPixels": int(np.count_nonzero(a.mask != b.mask)),
            "edgePairsDeltaBMinusA": b.diagnostic["edgePairs"] - a.diagnostic["edgePairs"],
            "p10DeltaBMinusA": None if p10_a is None or p10_b is None else p10_b - p10_a}


def output(root, rel, raw):
    dst = root / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    with dst.open("xb") as handle:
        handle.write(raw)
    return ref(rel, raw)


def write_json(root, rel, data):
    return output(root, rel, json_bytes(data))


def write_project(root, captures, accepted, report):
    originals = {}
    for c in captures:
        originals[c.name] = {path: output(root, f"source/{c.name}/{path}", raw) for path, raw in c.files.items()
                             if path == "capture-index.json" or path.split("/", 1)[0] in accepted}
    contract = write_json(root, "capture-contract.json", {"schema": BRIDGE, "kind": "project-side-diagnostic-only",
        "bridgeSha256": digest(Path(__file__).read_bytes()), "runs": {c.name: c.run for c in captures},
        "sourceRefs": originals, "method": report["method"],
        "limitations": LIMITATIONS})
    report["project"] = write_json(root, "project.json", {"schemaVersion": 1, "game": "EmberQuay",
                           "revision": captures[0].run["gitCommit"], "contract": contract})
    for district, frames in accepted.items():
        links = {}
        condition = f"{BRIDGE}/{district}/{SITES[district][0]}/{TARGET}"
        for c, f in zip(captures, frames):
            width, height = c.viewport
            folder = f"evidence/{c.name}/{district}"
            rgb = output(root, f"{folder}/site.ppm", f"P6\n{width} {height}\n255\n".encode() + f.rgb.tobytes())
            pgm = output(root, f"{folder}/bot-1.pgm", f"P5\n{width} {height}\n255\n".encode() + f.mask.tobytes())
            links[c.name] = write_json(root, f"{folder}/take.json", {"schemaVersion": 1, "runId": c.capture_id,
                "sourceContractSha256": contract["sha256"], "condition": condition, "fps": c.run["hertz"], "events": [],
                "frames": [{"tick": f.tick, "image": rgb, "mask": pgm, "landmarks": {}}]})
        report["maps"][district]["projectTakes"] = {"condition": condition, "capture": links["A"], "replay": links["B"]}


INPUT_ERRORS = (ValueError, OSError, TypeError, AttributeError, KeyError, IndexError, SyntaxError,
                OverflowError, Image.DecompressionBombError)


def measure(root_a, root_b, out):
    report = {"schema": BRIDGE, "status": "blocked", "releaseReady": False,
              "method": {"unit": "linear-luminance", "percentile": "nearest-rank P10", "neighbours": 4,
                         "radiusPx": RADIUS, "minEdgePairs": MIN_EDGES, "target": TARGET},
              "runs": {}, "maps": {}, "issues": [], "limitations": LIMITATIONS}
    captures = []
    for role, path in (("A", root_a), ("B", root_b)):
        try:
            c = Capture(path, role)
            captures.append(c)
            report["runs"][role] = {"captureId": c.capture_id, "indexSha256": digest(c.files["capture-index.json"]),
                "commit": c.run["gitCommit"], "sourceSha256": c.run["sourceSha256"], "seedUnsigned": c.run["seedUnsigned"],
                "viewport": c.viewport}
        except INPUT_ERRORS as error:
            report["issues"].append(f"{role}: {error}")
    if len(captures) == 2:
        a, b = captures
        if a.root == b.root or a.capture_id == b.capture_id:
            report["issues"].append("A and B must have different capture roots and run.captureId values")
        ignored = {"captureId", "startedAt", "transitionTickLimit"}
        changes = sorted(k for k in (a.run.keys() | b.run.keys()) - ignored if a.run.get(k) != b.run.get(k))
        if changes:
            report["issues"].append(f"A/B capture environment differs: {', '.join(changes)}")
    accepted = {}
    for district, (site, shot) in SITES.items():
        result = {"site": site, "inspection": shot, "status": "blocked", "takes": {}, "replay": None, "reasons": []}
        report["maps"][district] = result
        if report["issues"]:
            result["reasons"].extend(report["issues"])
            continue
        frames = []
        for c in captures:
            try:
                f = read_site(c, district)
                frames.append(f)
                result["takes"][c.name] = f.diagnostic
                result["reasons"].extend(f"{c.name}: {why}" for why in f.diagnostic["reasons"])
            except INPUT_ERRORS as error:
                result["reasons"].append(f"{c.name}: {error}")
        if len(frames) == 2:
            a, b = frames
            changed = [k for k in ("camera", "renderer", "gpu", "user_agent", "target_placement", "tick") if getattr(a, k) != getattr(b, k)]
            if changed:
                result["reasons"].append(f"A/B site conditions differ: {', '.join(changed)}")
            else:
                result["replay"] = replay(a, b)
            if not result["reasons"]:
                result["status"] = "measured"
                accepted[district] = frames
    if accepted:
        write_project(out, captures, accepted, report)
    if len(accepted) == len(SITES):
        report["status"] = "measured"
    path = write_json(out, "readability-report.json", report)["path"]
    print(f"{out / path}: {report['status']} ({len(accepted)}/{len(SITES)} pilot sites; no CS2 score)")
    return 0 if report["status"] == "measured" else 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture_a", type=Path)
    parser.add_argument("capture_b", type=Path)
    parser.add_argument("--out", type=Path, required=True, help="new output directory; captures are read only")
    args = parser.parse_args()
    out = args.out.resolve()
    if any(out.is_relative_to(root.resolve()) for root in (args.capture_a, args.capture_b)):
        parser.error("--out cannot be inside either capture root")
    try:
        out.mkdir(parents=True, exist_ok=False)
    except OSError as error:
        parser.error(str(error))
    return measure(args.capture_a, args.capture_b, out)


if __name__ == "__main__":
    raise SystemExit(main())
