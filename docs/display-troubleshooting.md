# Display troubleshooting

Kicia Graf automatically selects a graphics rendering mode.

If the application displays a white screen, black rectangles, missing icons,
graphic artifacts or flickering:

1. Close Kicia Graf.
2. Open a terminal.
3. Run:

   kicia-graf --display-settings

4. Select another rendering mode and save.
5. Start Kicia Graf again.
6. After closing it normally, confirm whether the image was displayed correctly.

Start with Automatic selection.

If the problem persists, try:
- Standard rendering
- Without Compositing Mode
- Without DMA-BUF Renderer

To restore automatic selection, open the settings window and choose
Automatic selection.

The settings belong to the current user. Administrator privileges are
not required.
