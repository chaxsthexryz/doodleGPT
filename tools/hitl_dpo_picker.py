#!/usr/bin/env python3
"""
DrawGPT Human-in-the-Loop DPO Picker

Zero-dependency local web studio for labeling DrawGPT candidate drawings
exported from Colab (`v6_hitl_pack.json`) into `v6_human_picks.json`.

Usage:
  python tools/hitl_dpo_picker.py --pack work/v6_hitl_pack.json --out work/v6_human_picks.json
  python tools/hitl_dpo_picker.py --demo --port 5186 --no-browser
"""

from __future__ import annotations

import argparse
import json
import math
import os
import threading
import time
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


STYLE_LABELS = {
    "": "Auto",
    "icons": "Clean Icons",
    "tuberlin": "Detailed Line (TU-Berlin)",
    "differsketching": "DifferSketching",
    "photosketch": "PhotoSketch",
    "quickdraw": "Quick, Draw!",
    "sketchy": "Sketchy",
    "creative": "Creative",
    "things": "Things",
    "seva": "Seva",
    "controlsketch": "ControlSketch",
}


def make_demo_pack() -> dict[str, Any]:
    """Build 5 clean synthetic vector prompts for local UI smoke testing."""

    def circle(cx: float, cy: float, r: float, steps: int = 20) -> list[list[float]]:
        return [
            [round(cx + r * math.cos(2 * math.pi * i / steps), 3), round(cy + r * math.sin(2 * math.pi * i / steps), 3)]
            for i in range(steps + 1)
        ]

    def rect(x0: float, y0: float, x1: float, y1: float) -> list[list[float]]:
        return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]

    def line(x0: float, y0: float, x1: float, y1: float) -> list[list[float]]:
        return [[x0, y0], [x1, y1]]

    demo_specs = [
        (0, "a coffee cup", "icons", 12),
        (1, "a house", "", None),
        (2, "a crescent moon", "tuberlin", 12),
        (3, "a sailboat", "differsketching", None),
        (4, "a butterfly", "photosketch", None),
    ]
    items = []
    for pid, phrase, style, hint in demo_specs:
        c0 = [rect(-0.5, -0.4, 0.5, 0.5), circle(0.0, -0.4, 0.5), line(-0.4, 0.7, 0.4, 0.7)]
        c1 = [rect(-0.55, -0.45, 0.55, 0.45), circle(0.55, 0.0, 0.2), line(-0.2, -0.7, -0.2, -0.9), line(0.2, -0.7, 0.2, -0.9)]
        c2 = [circle(0.0, 0.0, 0.55), line(-0.5, -0.5, 0.5, 0.5), line(-0.5, 0.5, 0.5, -0.5)]
        c3 = [circle(0.0, 0.0, 0.65)] + [
            line(-0.7 + 0.12 * j, -0.7, 0.7 - 0.12 * j, 0.7) for j in range(12)
        ]
        cands = [c0, c1, c2, c3]
        items.append(
            {
                "id": pid,
                "phrase": phrase,
                "style": style,
                "hint": hint,
                "candidates": [
                    {
                        "k": k,
                        "finished": k != 3,
                        "n_strokes": len(strokes),
                        "strokes": strokes,
                    }
                    for k, strokes in enumerate(cands)
                ],
            }
        )
    return {
        "version": 1,
        "model": "demo-synthetic-v5",
        "total_prompts": len(items),
        "items": items,
    }


class PickerStore:
    """Thread-safe JSON persistence for human DPO preference picks."""

    def __init__(self, pack_data: dict[str, Any], out_path: Path) -> None:
        self.pack_data = pack_data
        self.out_path = out_path
        self.lock = threading.Lock()
        self.items_by_id: dict[str, dict[str, Any]] = {
            str(item["id"]): item for item in pack_data.get("items", [])
        }
        self.picks: dict[str, dict[str, Any]] = self._load_existing()

    def _load_existing(self) -> dict[str, dict[str, Any]]:
        if not self.out_path.exists():
            return {}
        try:
            raw = json.loads(self.out_path.read_text(encoding="utf-8"))
        except Exception:
            return {}
        picks = raw.get("picks", raw) if isinstance(raw, dict) else {}
        if not isinstance(picks, dict):
            return {}
        cleaned: dict[str, dict[str, Any]] = {}
        for k, v in picks.items():
            sk = str(k)
            if sk in self.items_by_id and isinstance(v, dict) and v.get("status") in ("picked", "all_bad", "skip"):
                cleaned[sk] = v
        return cleaned

    def _write_atomic(self) -> None:
        self.out_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "pack_model": self.pack_data.get("model", ""),
            "total_prompts": len(self.items_by_id),
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "picks": self.picks,
        }
        tmp_path = self.out_path.with_name(self.out_path.name + ".tmp")
        tmp_path.write_text(json.dumps(payload, indent=1), encoding="utf-8")
        os.replace(tmp_path, self.out_path)

    def stats(self) -> dict[str, int]:
        total = len(self.items_by_id)
        picked = sum(1 for v in self.picks.values() if v.get("status") == "picked")
        all_bad = sum(1 for v in self.picks.values() if v.get("status") == "all_bad")
        skipped = sum(1 for v in self.picks.values() if v.get("status") == "skip")
        labeled = len(self.picks)
        return {
            "total": total,
            "picked": picked,
            "all_bad": all_bad,
            "skipped": skipped,
            "labeled": labeled,
            "remaining": max(0, total - labeled),
        }

    def get_state(self) -> dict[str, Any]:
        with self.lock:
            return {
                "version": self.pack_data.get("version", 1),
                "model": self.pack_data.get("model", ""),
                "total_prompts": len(self.items_by_id),
                "items": self.pack_data.get("items", []),
                "picks": dict(self.picks),
                "out_path": str(self.out_path),
                "stats": self.stats(),
                "style_labels": STYLE_LABELS,
            }

    def save_pick(self, body: dict[str, Any]) -> tuple[bool, str, dict[str, Any]]:
        pid = body.get("id")
        if pid is None:
            return False, "Missing 'id'", {}
        spid = str(pid)
        item = self.items_by_id.get(spid)
        if item is None:
            return False, f"Unknown prompt id: {spid}", {}

        status = body.get("status")
        if status not in ("picked", "all_bad", "skip"):
            return False, f"Invalid status: {status}", {}

        n_cands = len(item.get("candidates", []))
        if status == "picked":
            best = body.get("best")
            worst = body.get("worst")
            if not isinstance(best, int) or isinstance(best, bool) or not (0 <= best < n_cands):
                return False, f"Invalid best index: {best}", {}
            if worst is not None:
                if not isinstance(worst, int) or isinstance(worst, bool) or not (0 <= worst < n_cands) or worst == best:
                    return False, f"Invalid worst index: {worst}", {}
            entry: dict[str, Any] = {
                "status": "picked",
                "best": best,
                "worst": worst,
                "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
        else:
            entry = {
                "status": status,
                "best": None,
                "worst": None,
                "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }

        with self.lock:
            self.picks[spid] = entry
            self._write_atomic()
            return True, "ok", {"ok": True, "entry": entry, "stats": self.stats()}

    def delete_pick(self, pid: str) -> tuple[bool, str, dict[str, Any]]:
        spid = str(pid)
        if spid not in self.items_by_id:
            return False, f"Unknown prompt id: {spid}", {}
        with self.lock:
            existed = spid in self.picks
            if existed:
                del self.picks[spid]
                self._write_atomic()
            return True, "ok", {"ok": True, "deleted": existed, "stats": self.stats()}


HTML_PAGE = r"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DrawGPT v6 · Human DPO Picker</title>
  <style>
    :root {
      --bg: #f5f2eb;
      --paper: #fdfbf7;
      --surface: #ffffff;
      --ink: #1b2a4a;
      --ink-muted: #5b6475;
      --border: #dfd8cb;
      --accent: #24407a;
      --accent-soft: #e9effa;
      --best: #0f766e;
      --best-bg: #ecfdf5;
      --worst: #be123c;
      --worst-bg: #fff1f2;
      --loop: #b91c1c;
      --warn: #b45309;
      --shadow: 0 2px 10px rgba(27, 42, 74, 0.06);
      --radius: 12px;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    .app {
      max-width: 1060px;
      margin: 0 auto;
      padding: 14px 18px 28px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .topbar {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px 16px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .topbar-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .brand {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }

    .brand h1 {
      font-size: 16px;
      font-weight: 700;
      margin: 0;
      letter-spacing: -0.01em;
    }

    .save-path {
      font-size: 12px;
      color: var(--ink-muted);
      background: #f0ece3;
      padding: 3px 8px;
      border-radius: 999px;
      max-width: 340px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .stats {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }

    .stat-pill {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-weight: 600;
    }

    .stat-pill.picked { color: var(--best); border-color: #a7f3d0; background: var(--best-bg); }
    .stat-pill.skipped { color: var(--warn); border-color: #fde68a; background: #fffbeb; }
    .stat-pill.remaining { color: var(--ink); }

    .progress-wrap {
      position: relative;
      height: 10px;
      background: #e6e0d4;
      border-radius: 999px;
      overflow: visible;
    }

    .progress-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #1d4ed8, #0f766e);
      border-radius: 999px;
      transition: width 160ms ease;
    }

    .goal-marker {
      position: absolute;
      top: -4px;
      bottom: -4px;
      width: 2px;
      background: var(--ink);
      opacity: 0.55;
      pointer-events: none;
    }

    .goal-label {
      position: absolute;
      top: -17px;
      transform: translateX(-50%);
      font-size: 10px;
      font-weight: 700;
      color: var(--ink-muted);
      white-space: nowrap;
      pointer-events: none;
    }

    .prompt-header {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 18px;
      box-shadow: var(--shadow);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .prompt-title-block {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .prompt-index {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .prompt-phrase {
      font-size: 26px;
      font-weight: 750;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }

    .prompt-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .badge {
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .badge.mode-hint {
      background: #e8f5ee;
      border-color: #99e2c4;
      color: #065f46;
    }

    .badge.mode-unhinted {
      background: #eef2ff;
      border-color: #c7d2fe;
      color: #3730a3;
    }

    .badge.saved-status {
      background: var(--best-bg);
      border-color: #99e2c4;
      color: var(--best);
    }

    .badge.saved-status.is-bad {
      background: var(--worst-bg);
      border-color: #fecdd3;
      color: var(--worst);
    }

    .badge.saved-status.is-skip {
      background: #fffbeb;
      border-color: #fde68a;
      color: var(--warn);
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 680px) {
      .grid { grid-template-columns: 1fr; }
    }

    .card {
      position: relative;
      background: var(--surface);
      border: 2px solid var(--border);
      border-radius: var(--radius);
      padding: 10px 12px 12px;
      box-shadow: var(--shadow);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transition: transform 90ms ease, border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
      user-select: none;
    }

    .card:hover {
      border-color: #9aa8c4;
      transform: translateY(-1px);
    }

    .card.is-best {
      border-color: var(--best);
      background: var(--best-bg);
      box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.16);
    }

    .card.is-worst {
      border-color: var(--worst);
      background: var(--worst-bg);
      box-shadow: 0 0 0 3px rgba(190, 18, 60, 0.16);
    }

    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .card-key {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      color: var(--ink);
    }

    kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 22px;
      padding: 0 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 700;
      color: var(--ink);
      background: #f0ece3;
      border: 1px solid #cfc6b5;
      border-radius: 5px;
    }

    .card-meta {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .pill-mini {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: #f3efe6;
      color: var(--ink-muted);
    }

    .pill-mini.loop {
      background: #fee2e2;
      color: var(--loop);
      border: 1px solid #fecaca;
    }

    .pill-mini.best-tag {
      background: var(--best);
      color: #fff;
    }

    .pill-mini.worst-tag {
      background: var(--worst);
      color: #fff;
    }

    .canvas-box {
      width: 100%;
      aspect-ratio: 4 / 3;
      background: var(--paper);
      border: 1px solid #ebe5d9;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    canvas.sketch-canvas {
      width: 100%;
      height: 100%;
      display: block;
    }

    .controls {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px 14px;
      box-shadow: var(--shadow);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .btn-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    button {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: background-color 100ms ease, border-color 100ms ease;
    }

    button:hover:not(:disabled) {
      background: #f3efe6;
      border-color: #bdb39f;
    }

    button:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    button.primary {
      background: var(--best);
      border-color: var(--best);
      color: #fff;
    }

    button.primary:hover:not(:disabled) {
      background: #0d625b;
      border-color: #0d625b;
    }

    button.danger {
      color: var(--worst);
      border-color: #fecdd3;
      background: #fff5f6;
    }

    button.danger:hover:not(:disabled) {
      background: #ffe4e8;
    }

    .instruction-bar {
      font-size: 13px;
      color: var(--ink-muted);
      text-align: center;
      padding: 2px 4px;
    }

    .instruction-bar strong {
      color: var(--ink);
    }

    .toast {
      position: fixed;
      bottom: 18px;
      right: 18px;
      background: var(--ink);
      color: #fff;
      padding: 9px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      opacity: 0;
      pointer-events: none;
      transition: opacity 150ms ease;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
    }

    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <div class="app">
    <header class="topbar">
      <div class="topbar-row">
        <div class="brand">
          <h1>DrawGPT v6 · Human DPO Studio</h1>
          <span class="save-path" id="outPathBadge" title="Saved picks file">loading...</span>
        </div>
        <div class="stats">
          <span class="stat-pill picked" id="statPicked">Picked: 0</span>
          <span class="stat-pill skipped" id="statSkipped">Skipped/Bad: 0</span>
          <span class="stat-pill remaining" id="statRemaining">Remaining: 0</span>
          <button id="btnNextUnlabeled" type="button" title="Jump to next unlabeled [N]">
            Jump to unlabeled <kbd>N</kbd>
          </button>
        </div>
      </div>
      <div class="progress-wrap" id="progressWrap" style="margin-top: 8px;">
        <div class="progress-fill" id="progressFill"></div>
        <div class="goal-marker" id="goalMarker"><span class="goal-label" id="goalLabel">150 goal</span></div>
      </div>
    </header>

    <section class="prompt-header">
      <div class="prompt-title-block">
        <span class="prompt-index" id="promptIndex">Prompt 1 / 1</span>
        <div class="prompt-phrase" id="promptPhrase">Loading...</div>
      </div>
      <div class="prompt-badges">
        <span class="badge" id="styleBadge">Style: Auto</span>
        <span class="badge" id="modeBadge">Simple ~12</span>
        <span class="badge saved-status" id="savedBadge" style="display:none;">Saved</span>
      </div>
    </section>

    <main class="grid" id="cardGrid"></main>

    <section class="controls">
      <div class="btn-group">
        <button id="btnConfirmBest" class="primary" type="button" disabled>
          Best only (no worst) <kbd>Space</kbd>
        </button>
        <button id="btnAllBad" class="danger" type="button">
          All 4 bad <kbd>X</kbd>
        </button>
        <button id="btnSkip" type="button">
          Too similar / skip <kbd>S</kbd>
        </button>
      </div>
      <div class="btn-group">
        <button id="btnUndo" type="button" disabled>
          Undo <kbd>Z</kbd>
        </button>
        <button id="btnPrev" type="button">
          <kbd>&larr;</kbd> Prev
        </button>
        <button id="btnNext" type="button">
          Next <kbd>&rarr;</kbd>
        </button>
      </div>
    </section>

    <div class="instruction-bar" id="instructionBar">
      <strong>Step 1:</strong> Click or press <kbd>1</kbd>–<kbd>4</kbd> for the <strong>BEST</strong> drawing &rarr;
      <strong>Step 2:</strong> Click or press another <kbd>1</kbd>–<kbd>4</kbd> for the <strong>WORST</strong> (auto-saves),
      or press <kbd>Space</kbd>/<kbd>Enter</kbd> to save <strong>Best only</strong>.
    </div>
  </div>

  <div class="toast" id="toast">Saved</div>

  <script>
    const state = {
      items: [],
      picks: {},
      styleLabels: {},
      outPath: '',
      index: 0,
      pendingBest: null,
      draftWorst: null,
      undoStack: [],
      busy: false,
    };

    const el = {
      outPathBadge: document.getElementById('outPathBadge'),
      statPicked: document.getElementById('statPicked'),
      statSkipped: document.getElementById('statSkipped'),
      statRemaining: document.getElementById('statRemaining'),
      progressFill: document.getElementById('progressFill'),
      goalMarker: document.getElementById('goalMarker'),
      goalLabel: document.getElementById('goalLabel'),
      promptIndex: document.getElementById('promptIndex'),
      promptPhrase: document.getElementById('promptPhrase'),
      styleBadge: document.getElementById('styleBadge'),
      modeBadge: document.getElementById('modeBadge'),
      savedBadge: document.getElementById('savedBadge'),
      cardGrid: document.getElementById('cardGrid'),
      btnConfirmBest: document.getElementById('btnConfirmBest'),
      btnAllBad: document.getElementById('btnAllBad'),
      btnSkip: document.getElementById('btnSkip'),
      btnUndo: document.getElementById('btnUndo'),
      btnPrev: document.getElementById('btnPrev'),
      btnNext: document.getElementById('btnNext'),
      btnNextUnlabeled: document.getElementById('btnNextUnlabeled'),
      instructionBar: document.getElementById('instructionBar'),
      toast: document.getElementById('toast'),
    };

    let toastTimer = null;
    function showToast(msg) {
      el.toast.textContent = msg;
      el.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.toast.classList.remove('show'), 1400);
    }

    function currentItem() {
      return state.items[state.index] || null;
    }

    function nextUnlabeledIndex(fromIdx = -1) {
      const n = state.items.length;
      if (!n) return 0;
      for (let step = 1; step <= n; step++) {
        const idx = (fromIdx + step) % n;
        const pid = String(state.items[idx].id);
        if (!state.picks[pid]) return idx;
      }
      return Math.min(fromIdx + 1, n - 1);
    }

    function computeStats() {
      const total = state.items.length;
      let picked = 0;
      let skippedOrBad = 0;
      for (const v of Object.values(state.picks)) {
        if (v.status === 'picked') picked++;
        else skippedOrBad++;
      }
      const labeled = picked + skippedOrBad;
      return {
        total,
        picked,
        skippedOrBad,
        labeled,
        remaining: Math.max(0, total - labeled),
      };
    }

    function drawStrokes(canvas, strokes) {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(180, Math.round(rect.width * dpr));
      const h = Math.max(135, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      if (!strokes || !strokes.length) {
        ctx.fillStyle = '#9aa3b2';
        ctx.font = `${Math.round(13 * dpr)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('(empty drawing)', w / 2, h / 2);
        return;
      }

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const s of strokes) {
        for (const pt of s) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
      const spanX = Math.max(maxX - minX, 1e-6);
      const spanY = Math.max(maxY - minY, 1e-6);
      const pad = 0.10;
      const scale = Math.min((w * (1 - 2 * pad)) / spanX, (h * (1 - 2 * pad)) / spanY);
      const offX = (w - spanX * scale) / 2 - minX * scale;
      const offY = (h - spanY * scale) / 2 - minY * scale;

      ctx.strokeStyle = '#1b2a4a';
      ctx.fillStyle = '#1b2a4a';
      ctx.lineWidth = Math.max(1.8 * dpr, Math.min(w, h) * 0.014);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const s of strokes) {
        if (!s.length) continue;
        if (s.length === 1) {
          ctx.beginPath();
          ctx.arc(s[0][0] * scale + offX, s[0][1] * scale + offY, ctx.lineWidth * 0.5, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(s[0][0] * scale + offX, s[0][1] * scale + offY);
        for (let i = 1; i < s.length; i++) {
          ctx.lineTo(s[i][0] * scale + offX, s[i][1] * scale + offY);
        }
        ctx.stroke();
      }
    }

    function renderHeader() {
      const st = computeStats();
      el.statPicked.textContent = `Picked: ${st.picked}`;
      el.statSkipped.textContent = `Skipped/Bad: ${st.skippedOrBad}`;
      el.statRemaining.textContent = `Remaining: ${st.remaining}`;
      const pct = st.total ? (100 * st.labeled) / st.total : 0;
      el.progressFill.style.width = `${pct.toFixed(1)}%`;

      const goal = Math.min(150, st.total || 150);
      const goalPct = st.total ? (100 * goal) / st.total : 50;
      el.goalMarker.style.left = `${goalPct.toFixed(1)}%`;
      el.goalLabel.textContent = `${goal} goal`;

      el.btnUndo.disabled = state.undoStack.length === 0 || state.busy;
      el.btnPrev.disabled = state.index <= 0;
      el.btnNext.disabled = state.index >= state.items.length - 1;
    }

    function renderPrompt() {
      const item = currentItem();
      if (!item) return;
      const pid = String(item.id);
      const saved = state.picks[pid] || null;
      const activeBest = state.pendingBest !== null ? state.pendingBest : (saved && saved.status === 'picked' ? saved.best : null);
      const activeWorst = state.draftWorst !== null ? state.draftWorst : (saved && saved.status === 'picked' && state.pendingBest === null ? saved.worst : null);

      el.promptIndex.textContent = `Prompt ${state.index + 1} / ${state.items.length} (ID #${item.id})`;
      el.promptPhrase.textContent = item.phrase;
      const styleName = state.styleLabels[item.style] || item.style || 'Auto';
      el.styleBadge.textContent = `Style: ${styleName}`;

      if (item.hint === 12 || (typeof item.hint === 'number' && item.hint > 0)) {
        el.modeBadge.textContent = `Simple (~${item.hint} strokes)`;
        el.modeBadge.className = 'badge mode-hint';
      } else {
        el.modeBadge.textContent = 'Unhinted';
        el.modeBadge.className = 'badge mode-unhinted';
      }

      if (saved) {
        el.savedBadge.style.display = 'inline-flex';
        if (saved.status === 'picked') {
          const wText = saved.worst !== null && saved.worst !== undefined ? ` · Worst #${saved.worst + 1}` : ' · Best only';
          el.savedBadge.textContent = `Saved: Best #${saved.best + 1}${wText}`;
          el.savedBadge.className = 'badge saved-status';
        } else if (saved.status === 'all_bad') {
          el.savedBadge.textContent = 'Saved: All 4 bad';
          el.savedBadge.className = 'badge saved-status is-bad';
        } else {
          el.savedBadge.textContent = 'Saved: Skipped';
          el.savedBadge.className = 'badge saved-status is-skip';
        }
      } else {
        el.savedBadge.style.display = 'none';
      }

      el.btnConfirmBest.disabled = state.pendingBest === null || state.busy;
      if (state.pendingBest !== null) {
        el.instructionBar.innerHTML =
          `<strong>Best #${state.pendingBest + 1} selected.</strong> Click another card (or <kbd>1</kbd>–<kbd>4</kbd>) for <strong>WORST</strong> to save &amp; advance, or press <kbd>Space</kbd>/<kbd>Enter</kbd> for <strong>Best only</strong>.`;
      } else {
        el.instructionBar.innerHTML =
          `<strong>Step 1:</strong> Click or press <kbd>1</kbd>–<kbd>4</kbd> for the <strong>BEST</strong> drawing &rarr; <strong>Step 2:</strong> Pick <strong>WORST</strong> (auto-saves), or <kbd>Space</kbd> for Best only.`;
      }

      el.cardGrid.innerHTML = '';
      item.candidates.forEach((cand, idx) => {
        const card = document.createElement('div');
        card.className = 'card';
        if (activeBest === idx) card.classList.add('is-best');
        if (activeWorst === idx) card.classList.add('is-worst');

        const roleTag = activeBest === idx
          ? '<span class="pill-mini best-tag">BEST</span>'
          : activeWorst === idx
          ? '<span class="pill-mini worst-tag">WORST</span>'
          : '';
        const loopTag = cand.finished ? '' : '<span class="pill-mini loop">LOOP</span>';

        card.innerHTML = `
          <div class="card-top">
            <span class="card-key"><kbd>${idx + 1}</kbd> Option #${idx + 1}</span>
            <span class="card-meta">
              ${roleTag}
              ${loopTag}
              <span class="pill-mini">${cand.n_strokes} strokes</span>
            </span>
          </div>
          <div class="canvas-box">
            <canvas class="sketch-canvas"></canvas>
          </div>
        `;
        card.addEventListener('click', () => handleCandidateTap(idx));
        el.cardGrid.appendChild(card);
        const canvas = card.querySelector('canvas');
        requestAnimationFrame(() => drawStrokes(canvas, cand.strokes));
      });
    }

    function render() {
      renderHeader();
      renderPrompt();
    }

    async function submitPick(status, best, worst) {
      const item = currentItem();
      if (!item || state.busy) return;
      state.busy = true;
      const pid = String(item.id);
      const prevEntry = state.picks[pid] ? { ...state.picks[pid] } : null;
      const prevIdx = state.index;

      try {
        const res = await fetch('/api/pick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, status, best, worst }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Failed to save pick');
          return;
        }
        state.picks[pid] = data.entry;
        state.undoStack.push({ id: pid, index: prevIdx, prevEntry });
        if (status === 'picked' && worst !== null) {
          state.draftWorst = worst;
          render();
          await new Promise((r) => setTimeout(r, 160));
        }
        state.pendingBest = null;
        state.draftWorst = null;
        state.index = nextUnlabeledIndex(prevIdx);
        render();
      } catch (err) {
        showToast('Network error saving pick');
      } finally {
        state.busy = false;
        renderHeader();
      }
    }

    function handleCandidateTap(idx) {
      const item = currentItem();
      if (!item || state.busy || idx >= item.candidates.length) return;
      if (state.pendingBest === null) {
        state.pendingBest = idx;
        state.draftWorst = null;
        renderPrompt();
      } else if (state.pendingBest === idx) {
        state.pendingBest = null;
        state.draftWorst = null;
        renderPrompt();
      } else {
        const best = state.pendingBest;
        submitPick('picked', best, idx);
      }
    }

    async function handleUndo() {
      if (!state.undoStack.length || state.busy) return;
      const last = state.undoStack.pop();
      state.busy = true;
      try {
        if (last.prevEntry === null) {
          await fetch(`/api/pick/${encodeURIComponent(last.id)}`, { method: 'DELETE' });
          delete state.picks[last.id];
        } else {
          await fetch('/api/pick', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: Number(last.id),
              status: last.prevEntry.status,
              best: last.prevEntry.best,
              worst: last.prevEntry.worst,
            }),
          });
          state.picks[last.id] = last.prevEntry;
        }
        state.index = last.index;
        state.pendingBest = null;
        state.draftWorst = null;
        showToast('Undid last pick');
      } finally {
        state.busy = false;
        render();
      }
    }

    function goIndex(newIdx) {
      if (!state.items.length) return;
      state.index = Math.max(0, Math.min(state.items.length - 1, newIdx));
      state.pendingBest = null;
      state.draftWorst = null;
      render();
    }

    el.btnConfirmBest.addEventListener('click', () => {
      if (state.pendingBest !== null) submitPick('picked', state.pendingBest, null);
    });
    el.btnAllBad.addEventListener('click', () => submitPick('all_bad', null, null));
    el.btnSkip.addEventListener('click', () => submitPick('skip', null, null));
    el.btnUndo.addEventListener('click', handleUndo);
    el.btnPrev.addEventListener('click', () => goIndex(state.index - 1));
    el.btnNext.addEventListener('click', () => goIndex(state.index + 1));
    el.btnNextUnlabeled.addEventListener('click', () => goIndex(nextUnlabeledIndex(state.index)));

    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (['1', '2', '3', '4'].includes(key)) {
        e.preventDefault();
        handleCandidateTap(Number(key) - 1);
      } else if (key === ' ' || key === 'enter') {
        if (state.pendingBest !== null) {
          e.preventDefault();
          submitPick('picked', state.pendingBest, null);
        }
      } else if (key === 'x') {
        e.preventDefault();
        submitPick('all_bad', null, null);
      } else if (key === 's') {
        e.preventDefault();
        submitPick('skip', null, null);
      } else if (key === 'n') {
        e.preventDefault();
        goIndex(nextUnlabeledIndex(state.index));
      } else if (key === 'z' || e.key === 'Backspace') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goIndex(state.index - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goIndex(state.index + 1);
      } else if (e.key === 'Escape' && state.pendingBest !== null) {
        state.pendingBest = null;
        state.draftWorst = null;
        renderPrompt();
      }
    });

    window.addEventListener('resize', () => renderPrompt());

    async function boot() {
      const res = await fetch('/api/state');
      const data = await res.json();
      state.items = data.items || [];
      state.picks = data.picks || {};
      state.styleLabels = data.style_labels || {};
      state.outPath = data.out_path || '';
      el.outPathBadge.textContent = state.outPath;
      el.outPathBadge.title = state.outPath;
      state.index = nextUnlabeledIndex(-1);
      render();
    }

    boot();
  </script>
</body>
</html>
"""


def make_handler(store: PickerStore) -> type[BaseHTTPRequestHandler]:
    class PickerHandler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _send_html(self, html: str) -> None:
            raw = html.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path in ("/", "/index.html"):
                self._send_html(HTML_PAGE)
            elif path == "/api/state":
                self._send_json(HTTPStatus.OK, store.get_state())
            else:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path != "/api/pick":
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
                return
            # Another website open in the browser must not be able to post picks here.
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
            if host not in ("127.0.0.1", "localhost") or self.headers.get_content_type() != "application/json":
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "Forbidden"})
                return
            length = int(self.headers.get("Content-Length", "0") or 0)
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid JSON"})
                return
            ok, msg, payload = store.save_pick(body)
            if ok:
                self._send_json(HTTPStatus.OK, payload)
            else:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": msg})

        def do_DELETE(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            prefix = "/api/pick/"
            if not path.startswith(prefix):
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
                return
            pid = urllib.parse.unquote(path[len(prefix):])
            ok, msg, payload = store.delete_pick(pid)
            if ok:
                self._send_json(HTTPStatus.OK, payload)
            else:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": msg})

        def log_message(self, format: str, *args: Any) -> None:
            pass

    return PickerHandler


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main() -> int:
    parser = argparse.ArgumentParser(description="Local Human-in-the-Loop DPO picker for DrawGPT.")
    parser.add_argument("--pack", default="work/v6_hitl_pack.json", help="Input candidate pack JSON exported by Colab Part A.")
    parser.add_argument("--out", default="work/v6_human_picks.json", help="Output human picks JSON for Colab Part B.")
    parser.add_argument("--port", type=int, default=5186, help="Local port (default: 5186).")
    parser.add_argument("--demo", action="store_true", help="Run with 5 synthetic demo drawings instead of --pack.")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser.")
    args = parser.parse_args()

    out_path = Path(args.out).resolve()
    if args.demo:
        pack_data = make_demo_pack()
    else:
        pack_path = Path(args.pack).resolve()
        if not pack_path.exists():
            print(f"Error: Pack file not found: {pack_path}")
            print("Run Part A of colab/DrawGPT_Sketch_v6_HumanDPO.ipynb first, or test with --demo.")
            return 1
        pack_data = json.loads(pack_path.read_text(encoding="utf-8"))

    store = PickerStore(pack_data, out_path)
    server = ReusableThreadingHTTPServer(("127.0.0.1", args.port), make_handler(store))
    url = f"http://127.0.0.1:{args.port}/"
    stats = store.stats()
    print(f"DrawGPT Human DPO Picker running at {url}")
    print(f"Loaded {stats['total']} prompts ({stats['labeled']} already labeled) -> saving to {out_path}")
    if not args.no_browser:
        threading.Timer(0.35, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down picker server...")
    finally:
        server.shutdown()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
