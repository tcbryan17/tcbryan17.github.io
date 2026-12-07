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
                "position": [round(float(axis), 5) for axis in positions[i]],
            }
            for i, node in enumerate(nodes)
        ],
        "edges": edges,
    }
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
