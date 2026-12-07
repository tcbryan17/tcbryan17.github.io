"""Export Graphify JSON with a deterministic three-dimensional layout."""

import argparse
import json
from pathlib import Path

import networkx as nx


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("graphify_json", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--title", required=True)
    parser.add_argument("--commit")
    parser.add_argument("--reference-layout", type=Path, help="Captured Graphify positions and camera")
    args = parser.parse_args()

    raw = json.loads(args.graphify_json.read_text())
    nodes = sorted(raw["nodes"], key=lambda node: node["id"])
    index = {node["id"]: i for i, node in enumerate(nodes)}
    edges = sorted(
        {
            (index[link["source"]], index[link["target"]], link["confidence"] == "INFERRED")
            for link in raw["links"]
            if link["source"] != link["target"]
        }
    )

    graph = nx.Graph()
    graph.add_nodes_from(range(len(nodes)))
    graph.add_edges_from((source, target) for source, target, _ in edges)
    positions = nx.spring_layout(graph, dim=3, seed=42, iterations=120)
    payload = {
        "title": args.title,
        "commit": args.commit or raw.get("built_at_commit"),
        "nodes": [
            {
                "label": node["label"],
                "file": node.get("source_file"),
                "group": node.get("community"),
                "groupName": node.get("community_name"),
                "position": [round(float(axis), 5) for axis in positions[i]],
            }
            for i, node in enumerate(nodes)
        ],
        "edges": edges,
    }
    if args.reference_layout:
        reference = json.loads(args.reference_layout.read_text())
        if set(reference["positions"]) != set(index):
            parser.error("the reference layout must contain exactly the same Graphify nodes")
        width, height = reference["size"]
        fit_scale = min(width, height) / 2
        old_scale = reference["scale"]
        visual = {node["id"]: node for node in reference["nodes"]}
        payload["frame"] = [width / fit_scale, height / fit_scale]
        for node_id, i in index.items():
            point = reference["positions"][node_id]
            original = visual[node_id]
            x = (point["x"] - reference["view"]["x"]) * old_scale / fit_scale
            y = (reference["view"]["y"] - point["y"]) * old_scale / fit_scale
            payload["nodes"][i].update(
                color=original["color"],
                radius=round(original["size"] * old_scale / fit_scale, 6),
                position=[round(x, 5), round(y, 5), round(float(positions[i][2]) * 0.8, 5)],
            )

    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
