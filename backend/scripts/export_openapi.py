"""Write the backend OpenAPI schema to a JSON file, for generating frontend TypeScript types (Step 16).

Run from backend/:
    python -m scripts.export_openapi ..\\frontend\\openapi.json

The schema is built from the route definitions only, so no database is needed. Settings must still load
(DB_PASSWORD and JWT_SECRET_KEY in the project .env, or in the environment).
"""
import json
import sys
from pathlib import Path

from app.main import app


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python -m scripts.export_openapi <output-path>", file=sys.stderr)
        return 2

    output = Path(sys.argv[1])
    output.parent.mkdir(parents=True, exist_ok=True)
    # sort_keys and a trailing newline keep the file stable, so regenerated types diff cleanly.
    output.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote OpenAPI schema to {output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
