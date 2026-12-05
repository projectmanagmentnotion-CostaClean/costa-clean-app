"""Create a local retrospective, never transmit it."""
import argparse
from pathlib import Path
import re
from datetime import date
p=argparse.ArgumentParser()
p.add_argument("slug")
p.add_argument("--phase", required=True)
a=p.parse_args()
if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*",a.slug):
    p.error("Use slug lowercase with hyphens")
if "\n" in a.phase or "\r" in a.phase:
    p.error("Phase must be one line")
root=Path(__file__).resolve().parents[1]/"docs"/"lessons"
root.mkdir(parents=True,exist_ok=True)
path=root/f"{date.today()}-{a.slug}.md"
with path.open("x",encoding="utf-8") as f:
    f.write(f"# {a.slug}\n\nFase: {a.phase}\nEstado: borrador local; no compartir sin anonimizar.\n\n## Contexto\n\n## Problema y causa\n\n## Solución\n\n## Evidencia anonimizada\n\n## Aplicabilidad y riesgos\n\n## Propuesta al estándar\n\n## Revisión y decisión\n")
print(path)
