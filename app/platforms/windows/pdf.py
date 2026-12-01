"""Eksport HTML do PDF przez Microsoft WebView2."""

import re
from pathlib import Path


def export_pdf(api, html, filename="KiciaGraf.pdf", viewport_width=1600):
    """Generuje PDF w osobnym, ukrytym oknie WebView2."""
    pdf_window = None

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

        safe_name = re.sub(
            r'[<>:"/\\|?*\x00-\x1f]', "_", str(filename)
        )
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
        target_path = target_path.resolve()

        import webview

        outcome = {}

        pdf_window = webview.create_window(
            title="Eksport PDF",
            html=html,
            width=viewport_width,
            height=900,
            hidden=True,
            focus=False,
            resizable=False,
            text_select=False,
            zoomable=False,
            background_color="#FFFFFF",
        )
        if pdf_window is None:
            raise RuntimeError("Nie udało się utworzyć okna eksportu PDF.")

        if not pdf_window.events.loaded.wait(timeout=30):
            raise TimeoutError(
                "Dokument nie załadował się w ciągu 30 sekund."
            )

        browser = pdf_window.native.webview

        from Microsoft.Web.WebView2.Core import (
            CoreWebView2PrintMediaSize,
            CoreWebView2PrintOrientation,
        )
        from System import Action

        def start_print():
            core = browser.CoreWebView2
            if core is None:
                raise RuntimeError(
                    "Kontroler WebView2 nie został zainicjalizowany."
                )

            settings = core.Environment.CreatePrintSettings()
            settings.MediaSize = CoreWebView2PrintMediaSize.Custom
            settings.Orientation = CoreWebView2PrintOrientation.Landscape
            settings.PageWidth = 11.692913
            settings.PageHeight = 8.267717
            settings.MarginLeft = 0.333333
            settings.MarginRight = 0.333333
            settings.MarginTop = 0.333333
            settings.MarginBottom = 0.333333
            settings.ShouldPrintBackgrounds = True
            settings.ShouldPrintHeaderAndFooter = False

            outcome["task"] = core.PrintToPdfAsync(
                str(target_path), settings
            )

        if browser.InvokeRequired:
            browser.Invoke(Action(start_print))
        else:
            start_print()

        task = outcome.get("task")
        if task is None:
            raise RuntimeError("WebView2 nie rozpoczął generowania PDF.")

        if not task.Wait(60000):
            raise TimeoutError("Eksport PDF przekroczył limit 60 sekund.")

        if not task.GetAwaiter().GetResult():
            raise RuntimeError("WebView2 nie zdołał zapisać pliku PDF.")

        if not target_path.is_file() or target_path.stat().st_size == 0:
            raise RuntimeError("WebView2 nie utworzył poprawnego pliku PDF.")

        return api._success(path=str(target_path))

    except Exception as exc:
        return api._error(exc)

    finally:
        if pdf_window is not None:
            try:
                pdf_window.destroy()
            except Exception:
                pass
