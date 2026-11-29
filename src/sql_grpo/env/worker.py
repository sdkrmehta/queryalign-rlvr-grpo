"""Worker Supervisor: Dispatches queries to isolated sub-processes with active process termination."""

import multiprocessing as mp
from pathlib import Path
from typing import Any, Mapping, Optional, Set, Union

from sql_grpo.env.sqlite_sandbox import (
    DEFAULT_BYTE_LIMIT,
    DEFAULT_PROGRESS_OPCODES,
    DEFAULT_ROW_LIMIT,
    ExecutionResult,
    SQLiteSandbox,
)


def _apply_posix_resource_limits(memory_limit_bytes: Optional[int], cpu_seconds: float) -> None:
    """Applies best-effort memory and CPU resource limits inside Linux/Unix child workers."""
    try:
        import resource
    except ImportError:
        return

    try:
        if memory_limit_bytes and memory_limit_bytes > 0:
            resource.setrlimit(resource.RLIMIT_AS, (memory_limit_bytes, memory_limit_bytes))
    except Exception:
        pass

    try:
        cpu_cap = max(2, int(cpu_seconds) + 2)
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_cap, cpu_cap))
    except Exception:
        pass


def _worker_process_main(
    send_conn: Any,
    db_path_str: str,
    database_id: str,
    sql: str,
    allowed_tables: Optional[Set[str]],
    allowed_columns: Optional[Union[Set[str], Mapping[str, Set[str]]]],
    row_limit: int,
    byte_limit: int,
    timeout_seconds: float,
    progress_opcodes: int,
    memory_limit_bytes: Optional[int],
) -> None:
    """Isolated child worker entrypoint executed inside a dedicated OS process."""
    try:
        _apply_posix_resource_limits(memory_limit_bytes, timeout_seconds)
        sandbox = SQLiteSandbox(
            row_limit=row_limit,
            byte_limit=byte_limit,
            timeout_seconds=timeout_seconds,
            progress_opcodes=progress_opcodes,
            isolate_process=False,
        )
        result = sandbox.execute(
            db_path=Path(db_path_str),
            database_id=database_id,
            sql=sql,
            allowed_tables=allowed_tables,
            allowed_columns=allowed_columns,
        )
        send_conn.send(result)
    except Exception as exc:
        try:
            send_conn.send(
                ExecutionResult(
                    safe=False,
                    success=False,
                    complete=False,
                    error_code="WORKER_CRASH",
                    error_message_safe=f"Worker error: {type(exc).__name__}",
                    database_id=database_id,
                )
            )
        except Exception:
            pass
    finally:
        try:
            send_conn.close()
        except Exception:
            pass


class SandboxedWorkerSupervisor:
    """Supervises process-isolated query execution with hard wall-clock termination."""

    def __init__(
        self,
        hard_timeout_seconds: float = 3.0,
        memory_limit_mb: Optional[int] = 512,
    ):
        self.hard_timeout = hard_timeout_seconds
        self.memory_limit_bytes = (
            memory_limit_mb * 1024 * 1024 if memory_limit_mb and memory_limit_mb > 0 else None
        )

    @staticmethod
    def _terminate_and_reap(proc: mp.process.BaseProcess) -> None:
        """Terminates, force-kills if necessary, and joins/closes a worker process without leaking."""
        try:
            if proc.is_alive():
                proc.terminate()
                proc.join(timeout=0.25)
            if proc.is_alive():
                proc.kill()
                proc.join(timeout=0.5)
            if not proc.is_alive():
                proc.join(timeout=0.1)
        except Exception:
            pass
        finally:
            try:
                proc.close()
            except Exception:
                pass

    def run_query(
        self,
        db_path: Path,
        database_id: str,
        sql: str,
        allowed_tables: Optional[Set[str]] = None,
        allowed_columns: Optional[Union[Set[str], Mapping[str, Set[str]]]] = None,
        row_limit: int = DEFAULT_ROW_LIMIT,
        byte_limit: int = DEFAULT_BYTE_LIMIT,
        query_timeout: float = 2.0,
        progress_opcodes: int = DEFAULT_PROGRESS_OPCODES,
    ) -> ExecutionResult:
        """Executes a query inside a disposable spawned worker process and kills it on timeout."""
        ctx = mp.get_context("spawn")
        parent_conn, child_conn = ctx.Pipe(duplex=False)
        proc = ctx.Process(
            target=_worker_process_main,
            args=(
                child_conn,
                str(db_path),
                database_id,
                sql,
                allowed_tables,
                allowed_columns,
                row_limit,
                byte_limit,
                query_timeout,
                progress_opcodes,
                self.memory_limit_bytes,
            ),
            daemon=True,
        )

        try:
            proc.start()
        finally:
            # Close child pipe handle in parent so crash/EOF is immediately detectable
            try:
                child_conn.close()
            except Exception:
                pass

        try:
            ready = parent_conn.poll(timeout=self.hard_timeout)
            if not ready:
                self._terminate_and_reap(proc)
                return ExecutionResult(
                    safe=False,
                    success=False,
                    complete=False,
                    error_code="HARD_TIMEOUT_KILLED",
                    error_message_safe=f"Query exceeded hard process timeout ({self.hard_timeout}s)",
                    latency_ms=self.hard_timeout * 1000.0,
                    database_id=database_id,
                )

            try:
                result = parent_conn.recv()
            except (EOFError, OSError):
                self._terminate_and_reap(proc)
                return ExecutionResult(
                    safe=False,
                    success=False,
                    complete=False,
                    error_code="WORKER_CRASH",
                    error_message_safe="Worker subprocess exited unexpectedly without returning a result",
                    latency_ms=0.0,
                    database_id=database_id,
                )

            proc.join(timeout=1.0)
            self._terminate_and_reap(proc)
            return result
        finally:
            try:
                parent_conn.close()
            except Exception:
                pass
            if proc is not None:
                self._terminate_and_reap(proc)
