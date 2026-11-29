"""Database Registry: Manages canonical paths for approved SQLite databases.

Enforces strict database ID validation, path-traversal prevention, and root boundary containment.
"""

from pathlib import Path
import re
from typing import Dict, List

_SAFE_DB_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")
_ALLOWED_DB_SUFFIXES = {".sqlite", ".sqlite3", ".db"}


def _validate_db_id(db_id: str) -> str:
    if not isinstance(db_id, str) or not _SAFE_DB_ID_PATTERN.fullmatch(db_id):
        raise ValueError(f"Invalid database identifier '{db_id}': must match ^[A-Za-z0-9_-]+$")
    return db_id


class DatabaseRegistry:
    """Registry that maps database IDs to verified canonical filesystem paths."""

    def __init__(self, data_root: str | Path = "./data"):
        root_candidate = Path(data_root).resolve()
        if not root_candidate.exists():
            pkg_data = Path(__file__).resolve().parents[3] / "data"
            if pkg_data.exists():
                root_candidate = pkg_data
        self.data_root = root_candidate
        self._registry: Dict[str, Path] = {}

    def register(self, db_id: str, db_path: str | Path) -> None:
        """Register a database under an approved identifier within data_root."""
        clean_id = _validate_db_id(db_id)
        canonical_path = Path(db_path).resolve(strict=False)
        if canonical_path.suffix.lower() not in _ALLOWED_DB_SUFFIXES:
            raise ValueError(
                f"Security violation: DB file extension '{canonical_path.suffix}' is not permitted"
            )
        try:
            canonical_path.relative_to(self.data_root)
        except ValueError as exc:
            raise ValueError(
                f"Security violation: DB path {canonical_path} is outside data root {self.data_root}"
            ) from exc
        self._registry[clean_id] = canonical_path

    def get_path(self, db_id: str) -> Path:
        """Resolve database path. Raises KeyError if invalid/unregistered or FileNotFoundError if missing."""
        try:
            clean_id = _validate_db_id(db_id)
        except ValueError as exc:
            raise KeyError(str(exc)) from exc

        if clean_id not in self._registry:
            candidate_paths = [
                self.data_root / "raw" / "spider" / "database" / clean_id / f"{clean_id}.sqlite",
                self.data_root / "raw" / "bird" / clean_id / f"{clean_id}.sqlite",
                self.data_root / "fixtures" / f"{clean_id}.sqlite",
            ]
            for candidate in candidate_paths:
                try:
                    resolved = candidate.resolve(strict=True)
                except FileNotFoundError:
                    continue
                if resolved.is_file():
                    self.register(clean_id, resolved)
                    return resolved

            raise KeyError(
                f"Database ID '{clean_id}' is not registered and was not found under {self.data_root}"
            )

        path = self._registry[clean_id]
        try:
            resolved = path.resolve(strict=True)
            resolved.relative_to(self.data_root)
        except (FileNotFoundError, ValueError) as exc:
            raise FileNotFoundError(f"Registered DB file unavailable within data root: {path}") from exc
        if not resolved.is_file():
            raise FileNotFoundError(f"Registered DB file not found: {resolved}")
        return resolved

    def is_registered(self, db_id: str) -> bool:
        try:
            self.get_path(db_id)
            return True
        except (KeyError, FileNotFoundError, ValueError):
            return False

    def list_available_databases(self) -> List[str]:
        """Discovers and returns a list of valid SQLite databases contained within data_root."""
        discovered = set(self._registry.keys())

        def _within_root(path: Path) -> bool:
            try:
                resolved = path.resolve(strict=True)
                resolved.relative_to(self.data_root)
                return resolved.is_file()
            except (FileNotFoundError, ValueError):
                return False

        fixtures_dir = self.data_root / "fixtures"
        if fixtures_dir.is_dir():
            for f in fixtures_dir.glob("*.sqlite"):
                if _SAFE_DB_ID_PATTERN.fullmatch(f.stem) and _within_root(f):
                    discovered.add(f.stem)

        for rel_dir in (
            self.data_root / "raw" / "spider" / "database",
            self.data_root / "raw" / "bird",
        ):
            if rel_dir.is_dir():
                for d in rel_dir.iterdir():
                    if d.is_dir() and _SAFE_DB_ID_PATTERN.fullmatch(d.name):
                        candidate = d / f"{d.name}.sqlite"
                        if _within_root(candidate):
                            discovered.add(d.name)

        priority = [
            "test_company",
            "concert_singer",
            "car_1",
            "academic",
            "world_1",
            "chinook_1",
            "tvshow",
            "student_1",
        ]
        ordered = [db for db in priority if db in discovered]
        remainder = sorted(db for db in discovered if db not in priority)
        return ordered + remainder
