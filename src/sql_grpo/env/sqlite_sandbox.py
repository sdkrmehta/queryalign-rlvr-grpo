"""Hardened SQLite Sandbox: Read-only execution with authorizer, VM deadline, and row/byte caps."""

from dataclasses import dataclass, field
from pathlib import Path
import re
import sqlite3
import time
from typing import TYPE_CHECKING, Any, List, Mapping, Optional, Set, Tuple, Union

from sql_grpo.env.authorizer import create_sqlite_authorizer

if TYPE_CHECKING:
    from sql_grpo.env.worker import SandboxedWorkerSupervisor

DEFAULT_ROW_LIMIT = 5000
DEFAULT_BYTE_LIMIT = 1_048_576  # 1 MiB
DEFAULT_TIMEOUT_SECONDS = 2.0
DEFAULT_PROGRESS_OPCODES = 10000

_PATH_LIKE_RE = re.compile(r"(?:[A-Za-z]:\\|/)[^\s'\"`]+")


def _sanitize_sqlite_error(exc: Exception, fallback: str) -> str:
    """Returns concise single-line SQLite diagnostic text with any file paths redacted."""
    raw = " ".join(str(exc).split())
    if not raw:
        return fallback
    redacted = _PATH_LIKE_RE.sub("<path>", raw)
    if ".sqlite" in redacted.lower():
        redacted = re.sub(r"[^\s'\"`]*\.sqlite\d*", "<db>", redacted, flags=re.IGNORECASE)
    return redacted[:180]


def _estimate_value_bytes(val: Any) -> int:
    """Returns conservative serialized byte size estimate for a SQLite cell value."""
    if val is None:
        return 1
    if isinstance(val, (bytes, bytearray, memoryview)):
        return len(val)
    if isinstance(val, str):
        return len(val.encode("utf-8", errors="replace"))
    if isinstance(val, (int, float, bool)):
        return 8
    return len(str(val).encode("utf-8", errors="replace"))


def _estimate_row_bytes(row: Tuple[Any, ...]) -> int:
    return sum(_estimate_value_bytes(cell) for cell in row)


@dataclass
class ExecutionResult:
    safe: bool
    success: bool
    complete: bool
    rows: Optional[List[Tuple[Any, ...]]] = None
    columns: List[str] = field(default_factory=list)
    row_count_seen: int = 0
    bytes_seen: int = 0
    truncated: bool = False
    error_code: Optional[str] = None
    error_message_safe: Optional[str] = None
    latency_ms: float = 0.0
    database_id: str = ""


class SQLiteSandbox:
    """Manages secure, read-only query execution against SQLite databases."""

    def __init__(
        self,
        row_limit: int = DEFAULT_ROW_LIMIT,
        byte_limit: int = DEFAULT_BYTE_LIMIT,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        progress_opcodes: int = DEFAULT_PROGRESS_OPCODES,
        isolate_process: bool = False,
        hard_timeout_seconds: Optional[float] = None,
    ):
        self.row_limit = row_limit
        self.byte_limit = byte_limit
        self.timeout_seconds = timeout_seconds
        self.progress_opcodes = progress_opcodes
        self.isolate_process = isolate_process
        self.hard_timeout_seconds = (
            hard_timeout_seconds
            if hard_timeout_seconds is not None
            else max(self.timeout_seconds + 1.5, 3.0)
        )
        self._supervisor: Optional["SandboxedWorkerSupervisor"] = None

    def _get_supervisor(self) -> "SandboxedWorkerSupervisor":
        if self._supervisor is None:
            from sql_grpo.env.worker import SandboxedWorkerSupervisor

            self._supervisor = SandboxedWorkerSupervisor(hard_timeout_seconds=self.hard_timeout_seconds)
        return self._supervisor

    def execute(
        self,
        db_path: Path,
        database_id: str,
        sql: str,
        allowed_tables: Optional[Set[str]] = None,
        allowed_columns: Optional[Union[Set[str], Mapping[str, Set[str]]]] = None,
    ) -> ExecutionResult:
        """Executes a single SQL query in the hardened read-only sandbox."""
        if self.isolate_process:
            return self._get_supervisor().run_query(
                db_path=db_path,
                database_id=database_id,
                sql=sql,
                allowed_tables=allowed_tables,
                allowed_columns=allowed_columns,
                row_limit=self.row_limit,
                byte_limit=self.byte_limit,
                query_timeout=self.timeout_seconds,
                progress_opcodes=self.progress_opcodes,
            )

        resolved = Path(db_path).resolve(strict=True)
        # Properly escape filesystem path via RFC-8089 file URI; omit immutable=1 on mutable filesystems.
        uri = resolved.as_uri() + "?mode=ro"

        start_time = time.perf_counter()
        deadline = start_time + self.timeout_seconds

        def progress_callback() -> int:
            if time.perf_counter() > deadline:
                return 1  # Non-zero return interrupts SQLite VM execution
            return 0

        conn: Optional[sqlite3.Connection] = None
        cursor: Optional[sqlite3.Cursor] = None
        try:
            conn = sqlite3.connect(uri, uri=True, timeout=1.0)
            conn.execute("PRAGMA query_only = ON")

            # Attach strict default-deny C-level authorizer after connection setup
            auth = create_sqlite_authorizer(
                allowed_tables=allowed_tables,
                allowed_columns=allowed_columns,
            )
            conn.set_authorizer(auth)

            # Attach monotonic VM instruction deadline watchdog
            conn.set_progress_handler(progress_callback, self.progress_opcodes)

            cursor = conn.cursor()
            cursor.execute(sql)

            columns = [desc[0] for desc in (cursor.description or [])]

            # Fetch in bounded chunks up to row_limit + 1 and monitor cumulative byte budget
            rows: List[Tuple[Any, ...]] = []
            total_bytes = 0
            truncated = False
            chunk_size = min(256, max(1, self.row_limit + 1))

            while True:
                remaining_to_overflow = (self.row_limit + 1) - len(rows)
                if remaining_to_overflow <= 0:
                    truncated = True
                    break
                batch = cursor.fetchmany(min(chunk_size, remaining_to_overflow))
                if not batch:
                    break
                for row in batch:
                    rows.append(row)
                    total_bytes += _estimate_row_bytes(row)
                    if len(rows) > self.row_limit or (
                        self.byte_limit > 0 and total_bytes > self.byte_limit
                    ):
                        truncated = True
                        break
                if truncated:
                    break

            latency_ms = (time.perf_counter() - start_time) * 1000.0

            if truncated:
                return ExecutionResult(
                    safe=True,
                    success=True,
                    complete=False,
                    rows=None,
                    columns=columns,
                    row_count_seen=len(rows),
                    bytes_seen=total_bytes,
                    truncated=True,
                    error_code="RESULT_TRUNCATED",
                    error_message_safe="Result exceeded row or byte output limit",
                    latency_ms=latency_ms,
                    database_id=database_id,
                )

            return ExecutionResult(
                safe=True,
                success=True,
                complete=True,
                rows=rows,
                columns=columns,
                row_count_seen=len(rows),
                bytes_seen=total_bytes,
                truncated=False,
                latency_ms=latency_ms,
                database_id=database_id,
            )

        except sqlite3.ProgrammingError as e:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            err_lower = str(e).lower()
            err_code = "MULTIPLE_STATEMENTS" if "one statement" in err_lower else "PROGRAMMING_ERROR"
            return ExecutionResult(
                safe=False,
                success=False,
                complete=False,
                error_code=err_code,
                error_message_safe="Statement rejected by SQLite engine",
                latency_ms=latency_ms,
                database_id=database_id,
            )
        except (sqlite3.OperationalError, sqlite3.DatabaseError) as e:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            err_lower = str(e).lower()
            if "interrupted" in err_lower:
                err_code = "TIMEOUT"
                msg = "Query execution timed out"
                is_safe = True
            elif (
                "not authorized" in err_lower
                or "is prohibited" in err_lower
                or "readonly" in err_lower
                or "attempt to write" in err_lower
            ):
                err_code = "AUTH_DENIED"
                msg = "Operation denied by SQLite security controls"
                is_safe = False
            else:
                err_code = "SQLITE_OPERATIONAL_ERROR"
                msg = _sanitize_sqlite_error(e, "SQLite operational error during execution")
                is_safe = True

            return ExecutionResult(
                safe=is_safe,
                success=False,
                complete=False,
                error_code=err_code,
                error_message_safe=msg,
                latency_ms=latency_ms,
                database_id=database_id,
            )
        except Exception as e:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            return ExecutionResult(
                safe=False,
                success=False,
                complete=False,
                error_code="EXECUTION_ERROR",
                error_message_safe=f"Internal execution error: {type(e).__name__}",
                latency_ms=latency_ms,
                database_id=database_id,
            )
        finally:
            if cursor is not None:
                try:
                    cursor.close()
                except Exception:
                    pass
            if conn is not None:
                try:
                    conn.set_progress_handler(None, 0)
                    conn.set_authorizer(None)
                except Exception:
                    pass
                try:
                    conn.close()
                except Exception:
                    pass
