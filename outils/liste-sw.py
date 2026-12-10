"""Met à jour la liste des fichiers gardés en mémoire hors connexion (sw.js). Usage : python3 outils/liste-sw.py"""
import os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
fichiers = ["./", "index.html", "manifest.webmanifest"]
for d in ["css", "js", "icons", "vendor", "demo/exemple"]:
    for r, _, fs in sorted(os.walk(d)):
        fichiers += [os.path.join(r, f) for f in sorted(fs) if f != "LICENSE"]
s = open("sw.js").read()
a = s.index("const FICHIERS = ["); b = s.index("];", a) + 2
s = s[:a] + "const FICHIERS = [\n" + "".join(f'  "{f}",\n' for f in fichiers) + "];" + s[b:]
open("sw.js", "w").write(s)
print(len(fichiers), "fichiers")
