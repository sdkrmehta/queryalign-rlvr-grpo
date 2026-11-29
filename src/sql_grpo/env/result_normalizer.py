"""Result Normalizer: Canonicalizes SQLite outputs and performs deterministic multiset / ordered equivalence."""

from collections import Counter, defaultdict
from decimal import Decimal
import hashlib
import json
import math
from typing import Any, Dict, Iterable, List, Optional, Tuple


def _canonical_val(
    val: Any,
    strip_text: bool = False,
    coerce_numeric: bool = False,
) -> Tuple[str, Any]:
    """Converts a single SQLite cell value into a collision-free, deterministic typed tuple."""
    if val is None:
        return ("__NULL__", None)
    # Check bool before int because bool subclasses int in Python.
    if isinstance(val, bool):
        return ("bool", val)
    if isinstance(val, int):
        if coerce_numeric:
            return ("num", float(val))
        return ("int", val)
    if isinstance(val, float):
        if math.isnan(val):
            return ("float_nan", "nan")
        if math.isinf(val):
            return ("float_inf", 1 if val > 0 else -1)
        clean_f = 0.0 if val == 0.0 else float(val)
        return ("num" if coerce_numeric else "float", clean_f)
    if isinstance(val, Decimal):
        if val.is_nan():
            return ("decimal_nan", "nan")
        if val.is_infinite():
            return ("decimal_inf", 1 if val > 0 else -1)
        if coerce_numeric:
            return ("num", float(val))
        normalized_dec = val.normalize()
        # Preserve exact finite decimal value cleanly without exponent variance
        return ("decimal", "0" if normalized_dec == 0 else format(normalized_dec, "f"))
    if isinstance(val, (bytes, bytearray, memoryview)):
        return ("bytes", bytes(val).hex())

    text = str(val)
    if strip_text:
        text = text.strip()
    return ("str", text)


def _canonical_row(
    row: Tuple[Any, ...],
    strip_text: bool = False,
    coerce_numeric: bool = False,
) -> Tuple[Tuple[str, Any], ...]:
    """Canonicalizes a result row tuple."""
    return tuple(_canonical_val(v, strip_text=strip_text, coerce_numeric=coerce_numeric) for v in row)


def _encode_json_safe(item: Any) -> Any:
    if isinstance(item, tuple):
        return [_encode_json_safe(x) for x in item]
    return item


def canonical_row_bytes(
    row: Tuple[Any, ...],
    strip_text: bool = False,
    coerce_numeric: bool = False,
) -> bytes:
    """Produces a deterministic byte representation independent of Python hash seed."""
    canon = _canonical_row(row, strip_text=strip_text, coerce_numeric=coerce_numeric)
    return json.dumps(_encode_json_safe(canon), separators=(",", ":"), ensure_ascii=True).encode("utf-8")


def canonical_multiset_digest(
    rows: Iterable[Tuple[Any, ...]],
    ordered: bool = False,
    strip_text: bool = False,
    coerce_numeric: bool = False,
) -> str:
    """Streams canonical row encodings into a deterministic SHA-256 multiset or sequence digest."""
    row_encodings = [
        canonical_row_bytes(r, strip_text=strip_text, coerce_numeric=coerce_numeric)
        for r in rows
    ]
    if not ordered:
        row_encodings.sort()
    hasher = hashlib.sha256()
    hasher.update(b"O:" if ordered else b"U:")
    for enc in row_encodings:
        hasher.update(len(enc).to_bytes(4, "big"))
        hasher.update(enc)
    return hasher.hexdigest()


def _cells_match(
    cand_cell: Tuple[str, Any],
    gold_cell: Tuple[str, Any],
    float_tolerance: float,
) -> bool:
    if cand_cell == gold_cell:
        return True
    if float_tolerance <= 0.0:
        return False
    c_type, c_val = cand_cell
    g_type, g_val = gold_cell
    if c_type == g_type and c_type in ("float", "num"):
        return math.isclose(c_val, g_val, rel_tol=0.0, abs_tol=float_tolerance)
    return False


def _rows_match(
    cand_row: Tuple[Tuple[str, Any], ...],
    gold_row: Tuple[Tuple[str, Any], ...],
    float_tolerance: float,
) -> bool:
    if len(cand_row) != len(gold_row):
        return False
    if float_tolerance <= 0.0:
        return cand_row == gold_row
    return all(_cells_match(c, g, float_tolerance) for c, g in zip(cand_row, gold_row))


def compare_results(
    candidate_rows: Optional[List[Tuple[Any, ...]]],
    gold_rows: Optional[List[Tuple[Any, ...]]],
    ordered: bool = False,
    candidate_truncated: bool = False,
    float_tolerance: float = 0.0,
    strip_text: bool = False,
    coerce_numeric: bool = False,
) -> bool:
    """Compares candidate query results against gold query results under strict semantics.

    Policy:
        - Truncated or incomplete/None outputs never match.
        - NULL is distinct from 'None' and empty string ''.
        - int, float, bool, and str are distinct unless coerce_numeric=True.
        - Duplicate row multiplicities are preserved in unordered comparisons.
        - Strings preserve exact whitespace and case unless strip_text=True.
        - Floats match exactly by default (float_tolerance=0.0) or within abs_tol when configured.
    """
    if candidate_truncated:
        return False

    if candidate_rows is None or gold_rows is None:
        return False

    if len(candidate_rows) != len(gold_rows):
        return False

    cand_canon = [
        _canonical_row(r, strip_text=strip_text, coerce_numeric=coerce_numeric)
        for r in candidate_rows
    ]
    gold_canon = [
        _canonical_row(r, strip_text=strip_text, coerce_numeric=coerce_numeric)
        for r in gold_rows
    ]

    if ordered:
        for cand_row, gold_row in zip(cand_canon, gold_canon):
            if not _rows_match(cand_row, gold_row, float_tolerance):
                return False
        return True

    # Fast exact O(N) multiset check
    cand_counter = Counter(cand_canon)
    gold_counter = Counter(gold_canon)
    if cand_counter == gold_counter:
        return True

    if float_tolerance <= 0.0:
        return False

    # Tolerance-aware unordered multiset matching grouped by exact non-float structure
    def _skeleton(row: Tuple[Tuple[str, Any], ...]) -> Tuple[Any, ...]:
        return tuple(
            (t, "__FLOAT_SLOT__") if t in ("float", "num") else (t, v)
            for t, v in row
        )

    cand_buckets: Dict[Tuple[Any, ...], List[Tuple[Tuple[str, Any], ...]]] = defaultdict(list)
    gold_buckets: Dict[Tuple[Any, ...], List[Tuple[Tuple[str, Any], ...]]] = defaultdict(list)
    for r in cand_canon:
        cand_buckets[_skeleton(r)].append(r)
    for r in gold_canon:
        gold_buckets[_skeleton(r)].append(r)

    if set(cand_buckets.keys()) != set(gold_buckets.keys()):
        return False

    for skel, c_list in cand_buckets.items():
        g_list = gold_buckets[skel]
        if len(c_list) != len(g_list):
            return False
        # Sort by float coordinates so monotone tolerance pairing succeeds cleanly
        c_sorted = sorted(c_list, key=lambda row: [v if isinstance(v, (int, float)) else 0.0 for _, v in row])
        g_sorted = sorted(g_list, key=lambda row: [v if isinstance(v, (int, float)) else 0.0 for _, v in row])
        matched = [False] * len(g_sorted)
        for c_row in c_sorted:
            found = False
            for idx, g_row in enumerate(g_sorted):
                if not matched[idx] and _rows_match(c_row, g_row, float_tolerance):
                    matched[idx] = True
                    found = True
                    break
            if not found:
                return False
    return True
