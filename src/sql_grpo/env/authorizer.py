"""SQLite Authorizer Callback: Enforces low-level C-engine operation permissions."""

import sqlite3
from typing import Callable, Dict, Mapping, Optional, Set, Union

# Standard safe scalar, aggregate, math, date, and window functions permitted in SQLite SELECTs.
# Explicitly excludes extension loaders, file/host probes, and large-allocation helpers
# (e.g., load_extension, fts3_tokenizer, randomblob, zeroblob, sqlite_version, edit, readfile, writefile).
SAFE_SQL_FUNCTIONS: Set[str] = {
    "count", "sum", "avg", "min", "max", "total", "group_concat", "string_agg",
    "lower", "upper", "length", "octet_length", "substr", "substring",
    "trim", "ltrim", "rtrim", "replace", "instr", "hex", "unicode", "char", "quote",
    "round", "abs", "ceil", "ceiling", "floor", "mod", "power", "sqrt", "sign",
    "coalesce", "nullif", "ifnull", "iif",
    "strftime", "date", "time", "datetime", "julianday", "unixepoch",
    "cast", "like", "glob", "typeof",
    "rank", "dense_rank", "row_number", "ntile", "lag", "lead", "first_value", "last_value",
}

FORBIDDEN_TABLES: Set[str] = {
    "sqlite_master",
    "sqlite_schema",
    "sqlite_temp_master",
    "sqlite_temp_schema",
    "sqlite_sequence",
    "sqlite_stat1",
    "sqlite_stat4",
}

ALLOWED_DB_SCHEMAS: Set[str] = {"", "main"}


def create_sqlite_authorizer(
    allowed_tables: Optional[Set[str]] = None,
    allowed_columns: Optional[Union[Set[str], Mapping[str, Set[str]]]] = None,
    allowed_functions: Optional[Set[str]] = None,
) -> Callable[[int, Optional[str], Optional[str], Optional[str], Optional[str]], int]:
    """Factory creating a default-deny SQLite authorizer callback for read-only SELECTs."""
    # Preserve explicit empty set (`set()`) as an allowlist of zero items rather than disabling checks.
    norm_allowed_tables: Optional[Set[str]] = (
        {t.lower() for t in allowed_tables} if allowed_tables is not None else None
    )

    norm_cols_flat: Optional[Set[str]] = None
    norm_cols_by_table: Optional[Dict[str, Set[str]]] = None
    if allowed_columns is not None:
        if isinstance(allowed_columns, Mapping):
            norm_cols_by_table = {
                t.lower(): {c.lower() for c in cols}
                for t, cols in allowed_columns.items()
            }
        else:
            norm_cols_flat = {c.lower() for c in allowed_columns}

    norm_safe_funcs = (
        {f.lower() for f in allowed_functions}
        if allowed_functions is not None
        else set(SAFE_SQL_FUNCTIONS)
    )

    def authorizer_callback(
        action_code: int,
        arg1: Optional[str],
        arg2: Optional[str],
        db_name: Optional[str],
        trigger_or_view: Optional[str],
    ) -> int:
        # 1. Allow pure SELECT statement preparation
        if action_code == sqlite3.SQLITE_SELECT:
            return sqlite3.SQLITE_OK

        # 2. Reading a column from a table
        if action_code == sqlite3.SQLITE_READ:
            table_name = (arg1 or "").lower()
            column_name = (arg2 or "").lower()
            schema_name = (db_name or "").lower()

            # Deny temp/attached schemas outside main
            if schema_name not in ALLOWED_DB_SCHEMAS:
                return sqlite3.SQLITE_DENY

            # Deny internal SQLite system tables and pragma virtual table-valued functions
            if (
                table_name in FORBIDDEN_TABLES
                or table_name.startswith("sqlite_")
                or table_name.startswith("pragma_")
            ):
                return sqlite3.SQLITE_DENY

            # Enforce table allowlist when configured (including empty allowlists)
            if norm_allowed_tables is not None and table_name not in norm_allowed_tables:
                return sqlite3.SQLITE_DENY

            # Enforce column allowlist (per-table mapping or flat set) when configured
            if column_name:
                if norm_cols_by_table is not None:
                    allowed_for_tbl = norm_cols_by_table.get(table_name)
                    if allowed_for_tbl is None or column_name not in allowed_for_tbl:
                        return sqlite3.SQLITE_DENY
                elif norm_cols_flat is not None and column_name not in norm_cols_flat:
                    return sqlite3.SQLITE_DENY

            return sqlite3.SQLITE_OK

        # 3. Invoking a SQL function (arg2 is function name)
        if action_code == sqlite3.SQLITE_FUNCTION:
            func_name = (arg2 or "").lower()
            if func_name in norm_safe_funcs:
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY

        # 4. Default deny everything else (PRAGMA, ATTACH, DETACH, DDL, DML, TRANSACTIONS, RECURSIVE)
        return sqlite3.SQLITE_DENY

    return authorizer_callback
