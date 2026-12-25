"""
SQLite database helper module for TeamPulse – Team Availability Tracker.

Manages schema initialization, sample seed data, and parameterized CRUD queries
against the `members` table stored in `instance/team.db`.
"""

from contextlib import contextmanager
import os
import sqlite3
import tempfile
from typing import Dict, Iterator, List, Optional

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
INSTANCE_DIR = os.path.join(BASE_DIR, "instance")
IS_SERVERLESS = bool(
    os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
)
DEFAULT_DB_PATH = os.environ.get("DATABASE_PATH") or (
    os.path.join(tempfile.gettempdir(), "team.db")
    if IS_SERVERLESS
    else os.path.join(INSTANCE_DIR, "team.db")
)

SAMPLE_MEMBERS = [
    ("Rithika", "Full Stack Developer", 1),
    ("Nishalini", "Frontend Developer", 1),
    ("Shalini", "Backend Developer", 1),
    ("Blesswin", "Python Developer", 0),
    ("John", "Database Developer", 0),
    ("Priya", "UI/UX Designer", 1),
    ("Arun", "API Developer", 0),
    ("Divya", "QA Engineer", 1),
]


@contextmanager
def get_connection(db_path: str = DEFAULT_DB_PATH) -> Iterator[sqlite3.Connection]:
    """Open a SQLite connection configured to return dict-like rows and close it cleanly."""
    db_dir = os.path.dirname(os.path.abspath(db_path))
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def row_to_member_dict(row: sqlite3.Row) -> Dict:
    """Convert a database row into an API-ready member dictionary."""
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "role": row["role"],
        "available": bool(row["available"]),
    }


def init_db(db_path: str = DEFAULT_DB_PATH) -> None:
    """Create the members table if needed and seed 8 sample members once."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1))
            )
            """
        )

        count = conn.execute("SELECT COUNT(*) FROM members").fetchone()[0]
        if count == 0:
            conn.executemany(
                "INSERT INTO members (name, role, available) VALUES (?, ?, ?)",
                SAMPLE_MEMBERS,
            )
        conn.commit()


def get_all_members(db_path: str = DEFAULT_DB_PATH) -> List[Dict]:
    """Fetch all team members ordered by ID."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT id, name, role, available FROM members ORDER BY id ASC"
        ).fetchall()
    return [row_to_member_dict(row) for row in rows]


def get_member_by_id(
    member_id: int, db_path: str = DEFAULT_DB_PATH
) -> Optional[Dict]:
    """Fetch a single team member by ID, or None if not found."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT id, name, role, available FROM members WHERE id = ?",
            (member_id,),
        ).fetchone()
    return row_to_member_dict(row) if row is not None else None


def update_member_availability(
    member_id: int, available: bool, db_path: str = DEFAULT_DB_PATH
) -> Optional[Dict]:
    """
    Update a member's availability using a parameterized SQL query.

    Returns the freshly queried member record if found, otherwise None.
    """
    init_db(db_path)
    availability_flag = 1 if available else 0
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "UPDATE members SET available = ? WHERE id = ?",
            (availability_flag, member_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None

        row = conn.execute(
            "SELECT id, name, role, available FROM members WHERE id = ?",
            (member_id,),
        ).fetchone()
    return row_to_member_dict(row) if row is not None else None
