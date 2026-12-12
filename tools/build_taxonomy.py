#!/usr/bin/env python3
"""Build the sidebar taxonomy (data/taxonomy.json + .js) from data-src/taxonomy.txt.

The tree follows the structure of a printed 六法全書: 7 top-level parts, each split into
groups of about 5-7 entries.  Leaves are law ids from data/index.json.  A section
"@<parentId>" groups that parent's sub-regulations; parents without such a section list
their children directly (in index order) beneath them in the app.

Validation: every law in the index must be reachable exactly once; levels with more than
7 entries are reported as warnings.
"""
import json, os, re, sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_study import jsave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data-src", "taxonomy.txt")
OUT = os.path.join(ROOT, "data", "taxonomy.json")
ID_RE = re.compile(r"^[a-z][a-z0-9_]*$")


def parse(lines):
    tree, subs = [], {}
    stack = [(-1, tree)]  # (indent, children list)
    for ln, raw in enumerate(lines, 1):
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        ind = len(line) - len(line.lstrip(" "))
        if ind % 2:
            sys.exit(f"taxonomy.txt:{ln}: indent must be a multiple of 2")
        text = line.strip()
        if ind == 0 and text.startswith("@"):
            lst = subs.setdefault(text[1:], [])
            stack = [(-1, lst)]
            continue
        while stack[-1][0] >= ind:
            stack.pop()
        parent = stack[-1][1]
        if ID_RE.match(text):
            parent.append(text)
        else:
            node = {"n": text, "c": []}
            parent.append(node)
            stack.append((ind, node["c"]))
    return tree, subs


def walk(nodes, path, out, warn):
    if len(nodes) > 7:
        warn.append(f"{' > '.join(path) or '(root)'}: {len(nodes)} entries")
    for n in nodes:
        if isinstance(n, str):
            out.append((n, path))
        else:
            walk(n["c"], path + [n["n"]], out, warn)


def main():
    idx = json.load(open(os.path.join(ROOT, "data", "index.json"), encoding="utf-8"))["laws"]
    laws = {l["id"]: l for l in idx}
    children = defaultdict(list)
    for l in idx:
        if l.get("parent"):
            children[l["parent"]].append(l["id"])

    tree, subs = parse(open(SRC, encoding="utf-8").read().splitlines())
    placed, warn, errs = [], [], []
    walk(tree, [], placed, warn)
    for pid, nodes in subs.items():
        if pid not in laws:
            errs.append(f"@{pid}: unknown parent law")
        walk(nodes, ["@" + pid], placed, warn)
    for pid, ch in children.items():
        if pid not in subs and len(ch) > 7:
            warn.append(f"{pid}: {len(ch)} children listed flat (add an @{pid} section)")

    seen = defaultdict(list)
    for lid, path in placed:
        seen[lid].append(" > ".join(path))
        if lid not in laws:
            errs.append(f"unknown law id {lid} ({' > '.join(path)})")
    for lid, paths in seen.items():
        if len(paths) > 1:
            errs.append(f"{lid} placed {len(paths)} times: {paths}")
    for l in idx:
        lid, par = l["id"], l.get("parent")
        if lid in seen:
            continue
        if par and par in laws and par not in subs:
            continue  # shown directly under its parent
        errs.append(f"law not placed: {lid} {l['name']} (parent={par})")

    for w in warn:
        print("warning:", w)
    if errs:
        print("\n".join("error: " + e for e in errs))
        sys.exit(1)
    jsave(OUT, {"tree": tree, "subs": subs}, "__TAXONOMY__")
    print(f"taxonomy: {len(tree)} parts, {len(subs)} parent groupings, {len(placed)} placed of {len(idx)} laws")


if __name__ == "__main__":
    main()
