#!/usr/bin/env python3
"""Headless stills, moiré video, and console-error check at 390x844."""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "shots"
WIDTH, HEIGHT = 390, 844

STILLS = [
    ("f1-low-f2-low.png", 1.0, 80, 4.6),
    ("f1-low-f2-high.png", 1.0, 700, 4.6),
    ("f1-mid-f2-default.png", 7.83, 200, 5.2),
    ("f1-mid-f2-high.png", 7.83, 800, 5.2),
    ("f1-high-f2-low.png", 40.0, 100, 3.8),
    ("f1-high-f2-high.png", 40.0, 1000, 3.8),
]


def prepare(page, f1, f2, t, freeze=True):
    page.evaluate(
        """([f1, f2, t, freeze]) => {
          window.__pulsar.setFreqs(f1, f2);
          window.__pulsar.setTime(t, { freeze });
        }""",
        [f1, f2, t, freeze],
    )
    page.wait_for_timeout(80)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8765/")
    parser.add_argument("--skip-video", action="store_true")
    args = parser.parse_args()

    SHOTS.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []
    logs: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome",
            headless=True,
            args=["--use-gl=angle", "--ignore-certificate-errors"],
        )
        context = browser.new_context(
            viewport={"width": WIDTH, "height": HEIGHT},
            device_scale_factor=3,
            is_mobile=True,
            has_touch=True,
            user_agent=(
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) "
                "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
            ),
        )
        page = context.new_page()
        page.on("console", lambda msg: logs.append(f"{msg.type}: {msg.text}"))
        page.on("pageerror", lambda exc: errors.append(str(exc)))

        page.goto(args.url, wait_until="networkidle", timeout=30000)
        page.wait_for_function("() => window.__pulsar && window.__pulsar.getState().cssW > 0")
        page.wait_for_timeout(200)

        state = page.evaluate("() => window.__pulsar.getState()")
        print("initial state:", state)
        if errors:
            print("CONSOLE/PAGE ERRORS:", errors)
            browser.close()
            return 1

        for name, f1, f2, t in STILLS:
            prepare(page, f1, f2, t, freeze=True)
            path = SHOTS / name
            page.screenshot(path=str(path), type="png")
            print("wrote", path, "at", page.evaluate("() => window.__pulsar.getState()"))

        if not args.skip_video:
            frames_dir = SHOTS / "_frames"
            if frames_dir.exists():
                shutil.rmtree(frames_dir)
            frames_dir.mkdir()
            fps = 30
            seconds = 8
            n = fps * seconds
            # Mid/high setting shows the moiré clearly
            page.evaluate("() => window.__pulsar.setFreqs(18, 420)")
            for i in range(n):
                t = i / fps
                page.evaluate(
                    """(t) => { window.__pulsar.setTime(t, { freeze: true }); }""",
                    t,
                )
                # let one rAF apply
                page.evaluate("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
                page.screenshot(path=str(frames_dir / f"frame_{i:04d}.png"), type="png")
            out = SHOTS / "moir-spin.mp4"
            cmd = [
                "ffmpeg", "-y",
                "-framerate", str(fps),
                "-i", str(frames_dir / "frame_%04d.png"),
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-crf", "18",
                "-movflags", "+faststart",
                str(out),
            ]
            print("ffmpeg", " ".join(cmd))
            subprocess.check_call(cmd)
            shutil.rmtree(frames_dir)
            print("wrote", out)

        # unfreeze sanity + console check at default
        prepare(page, 7.83, 200, 0, freeze=False)
        page.wait_for_timeout(300)

        # filter noisy but benign logs; fail on error/pageerror
        interesting = [e for e in logs if e.startswith("error") or e.startswith("warning")]
        print("console messages:", logs)
        browser.close()

        if errors:
            print("PAGE ERRORS:", errors)
            return 1
        if any(e.startswith("error") for e in logs):
            print("CONSOLE ERRORS present")
            return 1
        print("headless check passed at 390x844, no console errors")
        if interesting:
            print("warnings:", interesting)
        return 0


if __name__ == "__main__":
    sys.exit(main())
