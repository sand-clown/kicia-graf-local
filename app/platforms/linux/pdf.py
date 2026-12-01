"""Eksport PDF przez GTK, WebKitGTK i Cairo."""

import re
import threading
from pathlib import Path

def export_pdf(api, html, filename="KiciaGraf.pdf", viewport_width=1600):
    """Eksportuje dokument HTML do PDF przez GTK, WebKit i Cairo."""
    try:
        if not isinstance(html, str) or not html.strip():
            raise ValueError("Nie przekazano dokumentu do eksportu.")
        if len(html.encode("utf-8")) > 10 * 1024 * 1024:
            raise ValueError("Dokument jest zbyt duży do eksportu (limit 10 MB).")

        try:
            viewport_width = int(viewport_width)
        except (TypeError, ValueError):
            viewport_width = 1600
        viewport_width = max(800, min(viewport_width, 10000))

        window = api._require_window()
        safe_name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(filename))
        safe_name = safe_name.strip(" .") or "KiciaGraf.pdf"
        if not safe_name.lower().endswith(".pdf"):
            safe_name += ".pdf"

        selected = api._create_file_dialog(
            "SAVE",
            directory=str(api._project_folder),
            save_filename=safe_name,
            file_types=("Pliki PDF (*.pdf)",),
        )
        target = api._dialog_path(selected)
        if target is None:
            return api._success(cancelled=True)

        target_path = Path(target).expanduser()
        if target_path.suffix.lower() != ".pdf":
            target_path = target_path.with_suffix(".pdf")

        from gi.repository import GLib

        completed = threading.Event()
        outcome = {}

        def start_render():
            offscreen = None

            def finish_error(message):
                outcome["error"] = str(message)
                try:
                    if offscreen is not None:
                        offscreen.destroy()
                finally:
                    completed.set()

            try:
                import cairo
                import gi
                gi.require_version("Gtk", "3.0")
                gi.require_version("WebKit2", "4.1")
                from gi.repository import Gtk, WebKit2

                offscreen = Gtk.OffscreenWindow()
                offscreen.set_default_size(viewport_width, 900)
                view = WebKit2.WebView()
                view.set_size_request(viewport_width, 900)
                offscreen.add(view)

                def snapshot_ready(webview_view, result, _data=None):
                    try:
                        image_surface = webview_view.get_snapshot_finish(result)
                        width = image_surface.get_width()
                        height = image_surface.get_height()

                        if width <= 0 or height <= 0:
                            raise RuntimeError("Dokument nie ma poprawnych wymiarów.")
                        if width * height > 80_000_000:
                            raise RuntimeError(
                                "Dokument jest zbyt duży do bezpiecznego renderowania."
                            )

                        page_width, page_height = 841.89, 595.28
                        margin = 24.0
                        usable_width = page_width - 2 * margin
                        usable_height = page_height - 2 * margin
                        scale = min(usable_width / width, 1.0)
                        source_page_height = usable_height / scale
                        page_count = max(
                            1, (height + source_page_height - 1) // source_page_height
                        )

                        pdf = cairo.PDFSurface(
                            str(target_path), page_width, page_height
                        )
                        context = cairo.Context(pdf)

                        for page_index in range(int(page_count)):
                            context.save()
                            context.translate(
                                margin,
                                margin - page_index * source_page_height * scale,
                            )
                            context.scale(scale, scale)
                            context.set_source_surface(image_surface, 0, 0)
                            context.paint()
                            context.restore()
                            if page_index + 1 < page_count:
                                pdf.show_page()

                        pdf.finish()
                        outcome["path"] = str(target_path.resolve())
                        outcome["pages"] = int(page_count)
                        offscreen.destroy()
                        completed.set()
                    except Exception as exc:
                        finish_error(exc)

                def on_loaded(webview_view, event):
                    if event == WebKit2.LoadEvent.FINISHED:
                        webview_view.get_snapshot(
                            WebKit2.SnapshotRegion.FULL_DOCUMENT,
                            WebKit2.SnapshotOptions.NONE,
                            None,
                            snapshot_ready,
                            None,
                        )

                view.connect("load-changed", on_loaded)
                offscreen.show_all()
                view.load_html(html, None)
            except Exception as exc:
                finish_error(exc)

            return GLib.SOURCE_REMOVE

        GLib.idle_add(start_render)

        if not completed.wait(timeout=60):
            raise TimeoutError("Eksport PDF przekroczył limit czasu (60 sekund).")
        if "error" in outcome:
            raise RuntimeError(outcome["error"])

        return api._success(
            path=outcome["path"],
            pages=outcome["pages"],
        )
    except Exception as exc:
        return api._error(exc)
