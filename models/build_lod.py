"""Build the lower-resolution character directly from its parametric source.

The authored profile reductions retain all seven pivots, the coloured
enamel, the instrument face and its helmet LEDs, including closed corners.
A global decimator can collapse these small, disconnected surfaces.
"""
from pathlib import Path
from runpy import run_path

run_path(str(Path(__file__).with_name("build_mochi.py")),
         init_globals={"MOCHI_DISTANCE": True}, run_name="__main__")
