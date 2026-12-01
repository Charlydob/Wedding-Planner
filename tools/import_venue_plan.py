"""Build private review drafts from official venue documentation."""
import argparse
import hashlib
import ipaddress
import json
import math
import re
import socket
from collections import deque
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from statistics import median
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import NAMESPACE_URL, uuid5

import numpy as np
import pymupdf
from PIL import Image

MAX_BYTES = 20 * 1024 * 1024
PLAN_WORD = re.compile(r"plano|floor.?plan|planimetr|layout|planos", re.I)
EXTENSIONS = {".pdf": "pdf", ".svg": "svg", ".png": "raster", ".jpg": "raster", ".jpeg": "raster",
              ".webp": "raster", ".glb": "model", ".gltf": "model", ".ifc": "model", ".obj": "model"}


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "a" and values.get("href"):
            self.anchor = [values["href"], values.get("title", "")]
            self.links.append(self.anchor)
        if tag in {"img", "source", "model-viewer", "iframe", "embed", "object"}:
            target = values.get("src") or values.get("data")
            if target:
                self.links.append([target, " ".join(values.get(key, "") for key in ("title", "alt"))])

    def handle_data(self, data):
        if self.anchor:
            self.anchor[1] += " " + data

    def handle_endtag(self, tag):
        if tag == "a":
            self.anchor = None


def host_key(host):
    return (host or "").lower().removeprefix("www.")


def validate_url(url, host):
    address = urlsplit(url)
    if address.scheme != "https" or host_key(address.hostname) != host or address.username or address.password or address.port not in (None, 443):
        raise ValueError("La fuente debe usar HTTPS en el dominio oficial indicado.")
    ips = {row[4][0] for row in socket.getaddrinfo(address.hostname, 443, type=socket.SOCK_STREAM)}
    if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
        raise ValueError("La fuente no tiene una dirección pública.")


def fetch(url, host):
    validate_url(url, host)

    class OfficialRedirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            validate_url(newurl, host)
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    opener = build_opener(OfficialRedirect())
    with opener.open(Request(url, headers={"User-Agent": "WeddingPlanner-PlanReview/1.0"}), timeout=10) as response:
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("Documento superior a 20 MiB.")
        return data, response.headers.get_content_type(), response.geturl()


def discover(website):
    host = host_key(urlsplit(website).hostname)
    seen, found = set(), {}
    queue = deque([(website, 0)])
    while queue and len(seen) < 10:
        page, depth = queue.popleft()
        if page in seen:
            continue
        seen.add(page)
        try:
            raw, mime, final = fetch(page, host)
        except (OSError, ValueError):
            continue
        if mime != "text/html":
            continue
        parser = Links()
        parser.feed(raw.decode("utf8", errors="replace"))
        for target, label in parser.links:
            url = urljoin(final, target).split("#", 1)[0]
            parsed = urlsplit(url)
            if parsed.scheme != "https" or host_key(parsed.hostname) != host:
                continue
            format_name = EXTENSIONS.get(Path(parsed.path.lower()).suffix)
            title = (label + " " + parsed.path).strip()
            if format_name and (format_name in {"pdf", "model"} or PLAN_WORD.search(title)):
                score = {"svg": 3, "pdf": 2, "raster": 1, "model": 0}[format_name] + (5 if PLAN_WORD.search(title) else 0)
                found[url] = {"url": url, "format": format_name, "score": score}
            elif not format_name and depth < 1 and re.search(r"evento|boda|sal.n|espacio|pazo|venue|plan", title, re.I):
                queue.append((url, depth+1))
    return sorted(found.values(), key=lambda row: (-row["score"], row["url"]))


def classify(raw, source):
    if raw.lstrip().startswith(b"%PDF-"):
        return "pdf"
    if b"<svg" in raw[:1024].lower():
        return "svg"
    return EXTENSIONS.get(Path(urlsplit(source).path.lower()).suffix)


def clip_line(start, end, crop):
    x, y = start
    dx, dy = end[0]-x, end[1]-y
    left, top, right, bottom = crop
    lo, hi = 0.0, 1.0
    for p, q in [(-dx, x-left), (dx, right-x), (-dy, y-top), (dy, bottom-y)]:
        if not p:
            if q < 0:
                return None
        elif p < 0:
            lo = max(lo, q/p)
        else:
            hi = min(hi, q/p)
    return ((x+lo*dx, y+lo*dy), (x+hi*dx, y+hi*dy)) if hi > lo else None


def distance(a, b):
    return math.hypot(b[0]-a[0], b[1]-a[1])


def runs(bits):
    edge = np.flatnonzero(np.diff(np.r_[False, bits, False]))
    return zip(edge[::2], edge[1::2])


def visible_stroke(start, end, pixels, factor, width):
    count = max(2, int(distance(start, end)*factor))
    positions = np.linspace(start, end, count)
    dx, dy = np.array(end)-start
    normal = np.array([-dy, dx])/distance(start, end)
    dark = np.zeros(count, dtype=bool)
    for offset in [-.29, 0, .29]:
        coordinates = np.rint((positions+normal*width*offset)*factor).astype(int)
        columns = np.clip(coordinates[:, 0], 0, pixels.shape[1]-1)
        rows = np.clip(coordinates[:, 1], 0, pixels.shape[0]-1)
        dark |= pixels[rows, columns] < 155
    pieces = []
    for a, b in runs(dark):
        if pieces and a-pieces[-1][1] <= factor*1.5:
            pieces[-1] = (pieces[-1][0], b)
        else:
            pieces.append((a, b))
    return [(tuple(positions[a]), tuple(positions[b-1])) for a, b in pieces if b-a >= factor*2.2]


def guide_matches(paths, measurements):
    guides = []
    for path in paths:
        if path["type"] != "s" or not 0 < (path.get("width") or 0) < .5:
            continue
        for entry in path["items"]:
            if entry[0] != "l":
                continue
            a, b = tuple(entry[1]), tuple(entry[2])
            span = distance(a, b)
            if span < 14:
                continue
            axis = 0 if abs(a[1]-b[1]) < .4 else 1 if abs(a[0]-b[0]) < .4 else None
            if axis is not None:
                guides.append((axis, a, b, span))
    matches = []
    for label in measurements:
        point = (label["x"], label["y"])
        metres = float(label["label"].replace(",", "."))
        ranked = []
        for axis, a, b, span in guides:
            along, across = sorted([a[axis], b[axis]]), abs(point[1-axis]-a[1-axis])
            if along[0] < point[axis] < along[1] and 1 <= across <= 8 and .025 <= metres/span <= .30:
                ranked.append((across, axis, along, metres/span))
        ranked.sort()
        if ranked and (len(ranked) == 1 or ranked[1][0]-ranked[0][0] >= .7):
            error, axis, along, ratio = ranked[0]
            matches.append({"label": label["label"], "axis": "xy"[axis], "sourceSpan": along, "metresPerUnit": ratio})
    return matches


def coherent_anchors(matches):
    if len(matches) < 3 or len({item["axis"] for item in matches}) != 2:
        return None
    scale = median(item["metresPerUnit"] for item in matches)
    if any(abs(item["metresPerUnit"]-scale) > scale*.055 for item in matches):
        return None
    return {axis: [[0, 0], [100, 100*scale]] for axis in ("x", "y")}


def candidate_rings(segments):
    vertices = {}
    for start, end, _ in segments:
        pair = [tuple(round(n/2) for n in point) for point in (start, end)]
        if pair[0] != pair[1]:
            vertices.setdefault(pair[0], set()).add(pair[1])
            vertices.setdefault(pair[1], set()).add(pair[0])
    rings, seen = [], set()
    for first in vertices:
        if first in seen or len(vertices[first]) != 2:
            continue
        path, previous, current = [first], None, first
        while len(path) <= 64:
            choices = vertices[current] - {previous}
            if len(vertices[current]) != 2 or not choices:
                break
            following = sorted(choices)[0]
            if following == first and len(path) >= 3:
                rings.append([[x*2, y*2] for x, y in path])
                break
            if following in path:
                break
            path.append(following)
            previous, current = current, following
        seen.update(path)
    return rings[:30]


def pdf_geometry(raw, options):
    with pymupdf.open(stream=raw, filetype="pdf") as doc:
        number = int(options.get("page", 1))
        if not 1 <= number <= len(doc):
            raise ValueError("Página del PDF inexistente.")
        page = doc[number-1]
        paths = page.get_drawings()
        words = page.get_text("words")
        bounds = (0, 0, page.rect.width, page.rect.height)
        crop = options.get("crop", bounds)
        dimensions = [{"label": word[4].rstrip("."), "x": round((word[0]+word[2])/2, 2),
                       "y": round((word[1]+word[3])/2, 2)}
                      for word in words if re.fullmatch(r"\d{1,3}[,.]\d{1,3}", word[4].rstrip("."))
                      and crop[0] <= word[0] <= crop[2] and crop[1] <= word[1] <= crop[3]]
        if not paths:
            scale = min(2, 1500/max(page.rect.width, page.rect.height))
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY)
            pixels = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)
            return raster_geometry(pixels, options, scale), [], {"page": number, "vectorPaths": 0, "imageObjects": len(page.get_images())}
        scale = min(3, 2200/max(page.rect.width, page.rect.height))
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY)
        pixels = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)
        segments, gaps = [], []
        for path in paths:
            width = path.get("width") or 0
            # Some drawings use white wall strokes as underlays for hatching. Measure visible ink after composition.
            if "s" not in path["type"] or width < options.get("minStroke", 1.2):
                continue
            for entry in path["items"]:
                if entry[0] != "l":
                    continue
                clipped = clip_line(tuple(entry[1]), tuple(entry[2]), crop)
                if not clipped or distance(*clipped) < 7:
                    continue
                parts = visible_stroke(*clipped, pixels, scale, width)
                segments.extend((a, b, width) for a, b in parts)
                gaps.extend({"from": previous[1], "to": following[0], "confidence": "Posible abertura"}
                            for previous, following in zip(parts, parts[1:]) if distance(previous[1], following[0]) >= 4)
        evidence = {"page": number, "vectorPaths": len(paths), "imageObjects": len(page.get_images()), "measurements": dimensions, "dimensionGuides": guide_matches(paths, dimensions), "candidateOpenings": gaps}
        return segments, crop, evidence


def raster_geometry(pixels, options, factor=1):
    segments = []
    for axis, data in enumerate([pixels, pixels.T]):
        minimum = max(12, int(data.shape[1]*.04))
        bands = []
        for row, values in enumerate(data):
            for left, right in runs(values < 120):
                if right-left < minimum:
                    continue
                match = next((band for band in reversed(bands[-200:]) if row-band[3] <= 2 and abs(band[0]-left) <= 3 and abs(band[1]-right) <= 3), None)
                if match:
                    match[3] = row
                else:
                    bands.append([left, right, row, row])
        for left, right, top, bottom in bands:
            if bottom-top < 1:
                continue
            y = (top+bottom)/2
            points = [(left/factor, y/factor), (right/factor, y/factor)]
            if axis:
                points = [(y0, x) for x, y0 in points]
            segments.append((*points, (bottom-top+1)/factor))
    return segments


def svg_geometry(raw):
    # svgpathtools applies the SVG transform stack. Strokes and closed straight outlines are candidates.
    from svgpathtools import Document, Line
    from io import StringIO
    document = Document(StringIO(raw.decode("utf8")))
    segments = []
    for path in document.paths():
        if len(segments) >= 1500:
            break
        width = float(re.match(r"[\d.]+", path.element.get("stroke-width", "1")).group()) if re.match(r"[\d.]+", path.element.get("stroke-width", "1")) else 1
        for segment in path:
            if isinstance(segment, Line):
                a, b = (segment.start.real, segment.start.imag), (segment.end.real, segment.end.imag)
                if distance(a, b) > 2:
                    segments.append((a, b, width))
    return segments


def mapper(anchors):
    values = sorted((float(px), float(metres)) for px, metres in anchors)
    if len(values) < 2 or any(b[0] <= a[0] or b[1] <= a[1] for a, b in zip(values, values[1:])):
        raise ValueError("Cada eje necesita dos anclas ordenadas y una escala creciente.")

    def convert(value):
        index = next((i for i, anchor in enumerate(values[1:], 1) if value <= anchor[0]), len(values)-1)
        p0, m0 = values[index-1]
        p1, m1 = values[index]
        return m0+(value-p0)*(m1-m0)/(p1-p0)

    return convert


def compile_geometry(segments, options, identity):
    anchors = options.get("anchors", {})
    if not anchors.get("x") or not anchors.get("y"):
        return None
    xmap, ymap = mapper(anchors["x"]), mapper(anchors["y"])
    points = [point for start, end, _ in segments for point in (start, end)]
    if not points:
        return None
    ox = min(xmap(x) for x, _ in points)-.65
    oy = min(ymap(y) for _, y in points)-.65

    def physical(point):
        return {"x": round(xmap(point[0])-ox, 4), "y": round(ymap(point[1])-oy, 4)}

    items, seen = [], set()
    for a, b, line_width in segments:
        start, end = physical(a), physical(b)
        dx, dy = end["x"]-start["x"], end["y"]-start["y"]
        span = math.hypot(dx, dy)
        if span < .24:
            continue
        identity_key = tuple(sorted((round(p["x"]/.12), round(p["y"]/.12)) for p in (start, end)))
        if identity_key in seen:
            continue
        seen.add(identity_key)
        thickness = distance((ymap(a[1]), xmap(a[0])), (ymap(a[1]+line_width), xmap(a[0])))
        items.append({"id": str(uuid5(NAMESPACE_URL, identity + "#wall-" + str(len(items)))), "type": "wall", "name": f"Pared {len(items)+1}",
                      "start": start, "end": end, "x": (start["x"]+end["x"])*25, "y": (start["y"]+end["y"])*25,
                      "width": span*50, "height": max(6, min(thickness, .9)*50), "angle": round(math.degrees(math.atan2(dy, dx))) % 360})
    zones = []
    for zone in options.get("zones", []):
        points = [physical(p) for p in zone["points"]]
        zones.append({"id": str(uuid5(NAMESPACE_URL, identity+"#zone-"+str(len(zones)))), "kind": zone["kind"], "name": zone["name"], "points": points})
    points = [physical(p) for start, end, _ in segments for p in (start, end)] + [p for z in zones for p in z["points"]]
    size = {"width": round(max(p["x"] for p in points)+.65, 3), "length": round(max(p["y"] for p in points)+.65, 3)}
    if not items or len(items) > 250 or any(not 3 <= extent <= 60 for extent in size.values()):
        return None
    return {"metric": True, "dimensions": size, "items": items, "zones": zones}


def process(options):
    name, website = options["name"], options["website"]
    source = options.get("source")
    candidates = [] if source else discover(website)
    source = source or next((candidate["url"] for candidate in candidates if candidate["score"] >= 5), None)
    report = {"version": 1, "name": name, "website": website, "candidates": candidates,
              "status": "sin documentación suficiente", "geometry": None,
              "provenance": {"source": source, "date": date.today().isoformat(), "permissions": "Pendiente de verificación. Solo revisión privada."}}
    if not source:
        return report
    if urlsplit(source).scheme != "https" or host_key(urlsplit(source).hostname) != host_key(urlsplit(website).hostname):
        raise ValueError("El plano debe proceder del dominio oficial indicado.")
    raw = Path(options["file"]).read_bytes() if options.get("file") else fetch(source, host_key(urlsplit(website).hostname))[0]
    if len(raw) > MAX_BYTES:
        raise ValueError("Documento superior a 20 MiB.")
    format_name = classify(raw, source)
    report["provenance"].update(format=format_name, sha256=hashlib.sha256(raw).hexdigest())
    crop, evidence = options.get("crop"), {}
    if format_name == "pdf":
        segments, crop, evidence = pdf_geometry(raw, options)
    elif format_name == "svg":
        segments = svg_geometry(raw)
    elif format_name == "raster":
        from io import BytesIO
        with Image.open(BytesIO(raw)) as image:
            original_width = image.width
            image.thumbnail((1700, 1700))
            segments = raster_geometry(np.asarray(image.convert("L")), options, image.width/original_width)
        evidence = {"vectorization": "Detección de trazos horizontales y verticales. Verifica símbolos, puertas y cotas."}
    else:
        report["status"] = "formato localizado; requiere revisión geométrica"
        return report
    if crop and format_name != "pdf":
        segments = [(*pair, width) for a, b, width in segments if (pair := clip_line(a, b, crop))]
    automatic = coherent_anchors(evidence.get('dimensionGuides', [])) if not options.get('anchors') else None
    prepared = {**options, 'anchors': automatic} if automatic else options
    geometry = compile_geometry(segments, prepared, source)
    report["observations"] = {**evidence, "candidateStrokes": len(segments), "candidateRings": candidate_rings(segments), "scaleAnchors": prepared.get("anchors", {}),
                              "automaticScale": bool(automatic),
                              "uncertain": ["Clasificación de símbolos y huecos", "Alturas 3D genéricas", "Geometría fuera del recorte"]}
    report["status"] = "borrador métrico para revisar" if geometry else "pendiente de calibración o depuración"
    report["geometry"] = geometry
    if geometry is None:
        report["candidateSegments"] = segments[:400]
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name")
    parser.add_argument("--website")
    parser.add_argument("--config", type=Path, help="Ficha o lista JSON para ejecución por lotes")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.config:
        records = json.loads(args.config.read_text(encoding="utf8"))
        if isinstance(records, dict):
            records = [records]
    elif args.name and args.website:
        records = [{"name": args.name, "website": args.website}]
    else:
        parser.error("Indica --name y --website, o --config.")
    args.out.mkdir(parents=True, exist_ok=True)
    for index, options in enumerate(records, 1):
        try:
            report = process(options)
        except (OSError, ValueError, RuntimeError) as error:
            report = {"version": 1, "name": options["name"], "status": "revisión necesaria", "error": str(error), "geometry": None}
        slug = re.sub(r"[^a-z0-9]+", "-", options["name"].casefold()).strip("-") or "establecimiento"
        target = args.out / f"{index:02d}-{slug}.json"
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf8")
        print(f"{target.name}  {report['status']}")


if __name__ == "__main__":
    main()
