"""Creates a deterministic SQLite fixture database for unit and security tests."""

from pathlib import Path
import sys

_SRC_DIR = Path(__file__).resolve().parents[2] / "src"
if str(_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(_SRC_DIR))

from sql_grpo.data.fixtures.create_fixtures import create_test_db  # noqa: E402

__all__ = ["create_test_db"]


if __name__ == "__main__":
    create_test_db(Path("data/fixtures/test_company.sqlite"))
