"""Génère les visages dessinés de la classe d'exemple (demo/exemple/01.jpg …)."""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from faux_trombinoscope import visage
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
rng = random.Random(77)
for i in range(1, 13):
    visage(rng).save(os.path.join(out, f"{i:02d}.jpg"), "JPEG", quality=80)
