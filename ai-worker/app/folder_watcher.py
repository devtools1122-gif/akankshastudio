from __future__ import annotations

import logging
import os
import re
import time
from pathlib import Path

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer

from app.tasks import process_media_task

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("atelier.folder_watcher")
WATCH_ROOT = Path(os.getenv("MEDIA_WATCH_DIR", "/data/uploads")).resolve()
SUPPORTED = {".cr2", ".nef", ".arw", ".jpg", ".jpeg", ".png", ".webp"}
UUID_PATTERN = re.compile(r"^[0-9a-fA-F-]{36}$")


class MediaHandler(FileSystemEventHandler):
    def on_created(self, event: FileSystemEvent) -> None:
        if event.is_directory:
            return
        path = Path(str(event.src_path)).resolve()
        if path.suffix.lower() not in SUPPORTED:
            return
        try:
            event_id = path.relative_to(WATCH_ROOT).parts[0]
        except (ValueError, IndexError):
            logger.warning("Ignoring file outside the event folder structure: %s", path)
            return
        if not UUID_PATTERN.fullmatch(event_id):
            logger.warning("Ignoring file under invalid event ID: %s", path)
            return
        for _ in range(12):
            try:
                size = path.stat().st_size
                time.sleep(1)
                if path.stat().st_size == size:
                    break
            except FileNotFoundError:
                return
        try:
            task = process_media_task.delay(str(path), event_id)
            logger.info("Queued %s as task %s", path.name, task.id)
        except Exception:
            logger.exception("Could not queue media file %s", path)


def watch() -> None:
    WATCH_ROOT.mkdir(parents=True, exist_ok=True)
    observer = Observer()
    observer.schedule(MediaHandler(), str(WATCH_ROOT), recursive=True)
    observer.start()
    logger.info("Watching %s for new event media.", WATCH_ROOT)
    try:
        while observer.is_alive():
            observer.join(1)
    except KeyboardInterrupt:
        logger.info("Stopping media folder watcher.")
    finally:
        observer.stop()
        observer.join()


if __name__ == "__main__":
    watch()