"""Maintenance only. Makes models/juneli from a clone of Juneli v1.0.2.

    pip install numpy onnx
    python scripts/shrink-juneli.py <clone of github.com/EigenOrbitLLC/nepali-voice>

The networks keep their shape. Their weights are stored in 8 bits instead of
16, with one scale for each output, and unpacked when the model is loaded.
"""
import csv
import re
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

SOURCE = Path(sys.argv[1]) / "src/eigenorbit_nepali_voice"
TARGET = Path(__file__).parents[1] / "models/juneli"
TARGET.mkdir(parents=True, exist_ok=True)

for name in ("letters", "step", "wave"):
    model = onnx.load(SOURCE / f"model/{name}.onnx")
    graph = model.graph
    readers = {}
    for node in graph.node:
        for value in node.input:
            readers.setdefault(value, []).append(node)
    weights, unpack, unpacked = [], [], set()
    for weight in graph.initializer:
        values = numpy_helper.to_array(weight)
        casts = readers.get(weight.name, [])
        if values.ndim < 2 or values.size < 4096 or {c.op_type for c in casts} != {"Cast"}:
            weights.append(weight)
            continue
        looked_up = any(n.op_type == "Gather" for c in casts for n in readers[c.output[0]])
        axis = 0 if values.ndim == 3 or looked_up else 1
        others = tuple(a for a in range(values.ndim) if a != axis)
        values = values.astype(np.float32)
        scale = np.maximum(np.abs(values).max(axis=others, keepdims=True) / 127, 1e-12)
        weights += [
            numpy_helper.from_array(np.round(values / scale).astype(np.int8), f"{weight.name}_8"),
            numpy_helper.from_array(scale.astype(np.float32), f"{weight.name}_scale"),
        ]
        for cast in casts:
            output = cast.output[0]
            unpacked.add(output)
            unpack += [
                helper.make_node("Cast", [f"{weight.name}_8"], [f"{output}_8"], to=TensorProto.FLOAT),
                helper.make_node("Mul", [f"{output}_8", f"{weight.name}_scale"], [output]),
            ]
    nodes = unpack + [n for n in graph.node if n.output[0] not in unpacked]
    del graph.node[:], graph.initializer[:]
    graph.node.extend(nodes)
    graph.initializer.extend(weights)
    onnx.checker.check_model(model)
    onnx.save(model, TARGET / f"{name}.onnx")

# English words and names as a Nepali reader says them. The voice learned from
# ordinary spelling, which leaves out the last virama.
words = {}
with open(SOURCE / "lexicon/english_ne.tsv", encoding="utf-8") as file:
    for row in csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE):
        if row["kind"] != "unit":
            word = row["word"] if row["kind"] == "acronym" else row["word"].lower()
            words.setdefault(word, re.sub("(\u094d[क-ह])\u094d(?=\\s|$)", r"\1", row["devanagari"]))
lines = (f"{word}\t{spoken}\n" for word, spoken in sorted(words.items()))
(TARGET / "words.tsv").write_text("".join(lines), encoding="utf-8")
