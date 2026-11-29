#!/bin/sh
set -e

# Ensure Render persistent disks (often mounted root-owned) are writable by appuser.
if [ "$(id -u)" = "0" ]; then
    for dir in /var/data "${DATA_ROOT:-/app/data}" "${OUTPUT_ROOT:-/app/outputs}" "${HF_HOME:-/app/.cache/huggingface}"; do
        if [ -n "$dir" ] && [ -d "$dir" ] && [ -w "$dir" ]; then
            chown -R appuser:appuser "$dir" 2>/dev/null || true
        elif [ -n "$dir" ] && [ ! -e "$dir" ]; then
            parent="$(dirname "$dir")"
            if [ -d "$parent" ] && [ -w "$parent" ]; then
                mkdir -p "$dir" 2>/dev/null || true
                chown -R appuser:appuser "$dir" 2>/dev/null || true
            fi
        fi
    done
    exec gosu appuser "$@"
fi

exec "$@"
