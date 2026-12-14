"""Parse cocpost.com unit pages into JSON: name, properties, tables (with headings), update history."""
import html
import json
import os
import re
import sys
from html.parser import HTMLParser


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = {"h1": None, "props": [], "tables": [], "history": []}
        self.stack = []
        self.text = None  # current capture buffer
        self.heading = None
        self.sub = None  # last h3
        self.table = None
        self.row = None
        self.cell = None
        self.in_prop = 0
        self.prop_depth = None
        self.depth = 0
        self.hist_depth = None
        self.hist_buf = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class") or ""
        if tag in ("script", "style"):
            self.skip += 1
        if tag not in ("br", "img", "input", "meta", "link", "hr", "source", "wbr"):
            self.depth += 1
        if tag in ("h1", "h2", "h3"):
            self.text = []
            self.htag = tag
        if tag == "table":
            self.table = {"heading": self.heading, "sub": self.sub, "head": [], "rows": []}
        if tag == "tr" and self.table is not None:
            self.row = []
        if tag in ("td", "th") and self.row is not None:
            self.cell = []
            self.cell_attrs = a
        if tag == "br" and self.cell is not None:
            self.cell.append(" ")
        if tag == "img" and self.cell is not None and a.get("alt"):
            self.cell.append(f"[{a['alt']}]")
        if "cp-unit-property" == cls.strip() and self.prop_depth is None:
            self.prop_depth = self.depth
            self.prop_buf = []
        if "cp-timeline" == cls.strip() and self.hist_depth is None:
            self.hist_depth = self.depth
        if self.hist_depth is not None and tag in ("div", "li", "p") and self.hist_buf and self.hist_buf[-1] != "\n":
            self.hist_buf.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip -= 1
        if tag in ("h1", "h2", "h3") and self.text is not None:
            t = re.sub(r"\s+", " ", "".join(self.text)).strip()
            if tag == "h1":
                self.out["h1"] = t
            elif tag == "h2":
                self.heading, self.sub = t, None
            else:
                self.sub = t
            self.text = None
        if tag in ("td", "th") and self.cell is not None:
            t = re.sub(r"\s+", " ", "".join(self.cell)).strip()
            span = int(self.cell_attrs.get("colspan", 1) or 1)
            self.row.append(t if span == 1 else {"t": t, "span": span, "rowspan": int(self.cell_attrs.get("rowspan", 1) or 1)})
            if self.cell_attrs.get("rowspan") and span == 1:
                self.row[-1] = {"t": t, "span": 1, "rowspan": int(self.cell_attrs["rowspan"])}
            self.cell = None
        if tag == "tr" and self.row is not None:
            (self.table["rows"] if any(isinstance(c, str) and True for c in self.row) and not self._is_head else self.table["head"]).append(self.row)
            self.row = None
        if tag == "table" and self.table is not None:
            self.out["tables"].append(self.table)
            self.table = None
        if tag not in ("br", "img", "input", "meta", "link", "hr", "source", "wbr"):
            if self.prop_depth is not None and self.depth == self.prop_depth:
                t = re.sub(r"\s+", " ", "".join(self.prop_buf)).strip()
                self.out["props"].append(t)
                self.prop_depth = None
            if self.hist_depth is not None and self.depth == self.hist_depth:
                self.out["history"] = [l.strip() for l in re.sub(r"[ \t]+", " ", "".join(self.hist_buf)).split("\n") if l.strip()]
                self.hist_depth = -1
            self.depth -= 1

    _is_head = False

    def handle_starttag_thead(self):
        pass

    def handle_data(self, data):
        if self.skip:
            return
        if self.text is not None:
            self.text.append(data)
        if self.cell is not None:
            self.cell.append(data)
        if self.prop_depth is not None:
            self.prop_buf.append(data + " ")
        if self.hist_depth is not None and self.hist_depth > 0:
            self.hist_buf.append(data)


class P2(P):
    def handle_starttag(self, tag, attrs):
        if tag == "thead":
            self._is_head = True
        if tag == "tbody":
            self._is_head = False
        super().handle_starttag(tag, attrs)


def parse(path):
    p = P2()
    p.feed(open(path, encoding="utf8").read())
    o = p.out
    for t in o["tables"]:
        t["heading"] = (t["heading"] or "").replace("[", "").strip()
    return o


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    res = {}
    for f in sorted(os.listdir(src)):
        if f.startswith("upgrade_") and f.endswith(".html") and re.match(r"upgrade_[0-9a-f]{4}-", f):
            res[f[8:-5]] = parse(os.path.join(src, f))
    json.dump(res, open(dst, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(res))
