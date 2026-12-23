#!/usr/bin/env python3
"""Generate a route-only SQLite database from the published JSON catalog."""

import argparse
import json
import os
import sqlite3
import tempfile
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

CATALOG = Path(__file__).resolve().parents[1] / "vendor/console-links/catalog.json"

SQL = """
CREATE TABLE metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE records (
    collection TEXT NOT NULL,
    position INTEGER NOT NULL,
    record TEXT NOT NULL,
    PRIMARY KEY (collection, position)
) WITHOUT ROWID;

CREATE VIEW original_rows AS
SELECT record ->> '$.id' AS id,
       record ->> '$.workspace' AS workspace,
       record ->> '$.url_template' AS url_template,
       record ->> '$.kind' AS kind,
       record ->> '$.page_type' AS page_type,
       record
FROM records WHERE collection = 'original_rows';

CREATE VIEW corrected_rows AS
SELECT record ->> '$.id' AS id,
       record ->> '$.workspace' AS workspace,
       record ->> '$.url_template' AS url_template,
       record ->> '$.kind' AS kind,
       record ->> '$.page_type' AS page_type,
       record
FROM records WHERE collection = 'corrected_rows';

CREATE VIEW route_ledger AS
SELECT record ->> '$.id' AS id,
       record ->> '$.workspace' AS workspace,
       record ->> '$.url_template' AS url_template,
       record ->> '$.direct.status' AS direct_status,
       record ->> '$.managed_support.status' AS managed_support_status,
       record
FROM records WHERE collection = 'route_ledger';

CREATE VIEW navigation AS
SELECT record ->> '$.workspace' AS workspace,
       record ->> '$.mode' AS mode,
       record ->> '$.parent' AS parent,
       record ->> '$.label' AS label,
       record ->> '$.url_template' AS url_template,
       record
FROM records WHERE collection = 'navigation';
"""


def partitions(catalog: dict[str, object]) -> Iterator[tuple[str, object]]:
    """Yield the JSON fields using dotted names for the console crosswalk."""
    for key, value in catalog.items():
        if key == "console_crosswalk":
            if not isinstance(value, dict):
                message = "Invalid historical crosswalk"
                raise TypeError(message)
            for field, content in value.items():
                yield f"{key}.{field}", content
        else:
            yield key, value


def serialize(value: object) -> str:
    """Encode an individual value as compact UTF-8 JSON."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def export(catalog: dict[str, object], output: Path) -> None:
    """Write and check the database before publishing it at the output path."""
    if sqlite3.sqlite_version_info < (3, 38, 0):
        msg = "SQLite 3.38 or newer is required"
        raise ValueError(msg)
    if catalog["schema_version"] != "1.0.0":
        msg = "Expected catalog schema 1.0.0"
        raise ValueError(msg)
    if output.exists():
        msg = f"Output already exists: {output}"
        raise FileExistsError(msg)

    with tempfile.TemporaryDirectory(
        prefix=".console-catalog-", dir=output.parent
    ) as tmp:
        staged = Path(tmp) / "catalog.sqlite"
        with closing(sqlite3.connect(staged)) as database:
            database.execute("SELECT json_valid('{}')").fetchone()
            database.executescript(SQL)
            with database:
                for key, value in partitions(catalog):
                    if isinstance(value, list):
                        database.executemany(
                            "INSERT INTO records VALUES (?, ?, ?)",
                            (
                                (key, position, serialize(row))
                                for position, row in enumerate(value)
                            ),
                        )
                    else:
                        database.execute(
                            "INSERT INTO metadata VALUES (?, ?)",
                            (key, serialize(value)),
                        )
                database.execute("PRAGMA user_version = 1")
            if database.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                msg = "SQLite integrity check failed"
                raise ValueError(msg)

        os.link(staged, output)


def main() -> None:
    """Export the frozen corpus to a caller-supplied path."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="path to a new SQLite database")
    parser.add_argument(
        "--catalog", type=Path, default=CATALOG, help="path to the source JSON"
    )
    args = parser.parse_args()
    try:
        export(json.loads(args.catalog.read_text(encoding="utf-8")), args.output)
    except (KeyError, OSError, TypeError, ValueError, sqlite3.Error) as error:
        parser.exit(1, f"export failed: {error}\n")


if __name__ == "__main__":
    main()
