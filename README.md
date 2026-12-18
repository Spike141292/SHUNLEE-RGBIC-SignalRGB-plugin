# SHUNLEE RGBIC for SignalRGB

Experimental native LAN add-on for the Surplife SHUNLEE RGBIC acoustic panel controller (firmware family WF.52.AA). No external bridge, firmware changes, cloud API, credentials, or additional background process required. Version 0.2.0 uses an internal SignalRGB discovery service to forward device-side local UDP messages to the controller over TCP.

## Installation

1. Pair the controller with the 2.4 GHz Wi-Fi using Surplife. Keep the controller reachable from your SignalRGB PC; reserve its IP in DHCP.
2. In SignalRGB, open Add-ons and add the repository URL: https://github.com/Spike141292/SHUNLEE-RGBIC-SignalRGB-plugin
3. Restart SignalRGB if the service does not appear. Open Devices / Third Party Services / SHUNLEE RGBIC and enter the controller's local IPv4 address.
4. Choose the resulting SHUNLEE device in Devices. Start with **Forced** lighting and test red, green, blue and black. Then choose **Canvas** and arrange the device in the layout.
5. Turn off or disable other applications that actively control the controller, including any polling Magic Home integration that repeatedly fails to recognize the device.

## Settings

- Uniform (default): average the configured active IC canvas positions and send a single color to all 20 wire positions.
- Per IC (configured): read individual canvas colors from the selected number of active IC positions (1–20; default 14) and pad the remaining wire positions with black, matching the captured app packet format.
- 20 zones (experimental): retained for compatibility; exposes and sends all 20 wire positions.
- IC test mode: Single IC illuminates exactly one selected wire position (1–20) in red; RGB bands draws three color bands across the active positions. Both bypass the canvas and limit brightness to 50%. Set Off for normal rendering.
- Manufacturer setup: longest strip length in metres × 16, rounded to the nearest IC; start with one effect segment in Surplife. For the 89 cm kit use 14 ICs per segment, one segment. Shorter 56 cm and 38 cm strips have 10 and 6 ICs confirmed by on-device tests. This is a local layout setting only; the add-on does not rewrite controller configuration.
- The manufacturer's effect segment count is not a physical output count. Independent physical control of parallel strips has not been established; the add-on deliberately exposes one logical chain rather than inventing individual devices.
- Color transition (fade): defaults to 250 ms, adjustable from Off to 750 ms. Independent RGB interpolation between successive IC colors softens hard effect edges; 15–20 fps recommended. Full-black frames, diagnostics and shutdown bypass interpolation. Brightness/power behavior is unchanged.
- Update rate: starts at 8 fps; increase only if stable. Unchanged frames are suppressed, with a periodic refresh.
- Maximum brightness, reverse zone order, power-off on shutdown (enabled by default). Black canvas uses the controller's verified power-off command; nonblack restores power.

## Status

The TCP power commands and uniform HSV color commands were tested on the physical controller via PowerShell. Version 0.2.0 separates the UDP rendering plugin from the TCP relay service because the device runtime cannot import TCP. The relay accepts only loopback-origin messages, validates private IPv4 addresses and the fixed SHUNLEE color format, and sends only the verified lighting protocol to TCP port 5577. Automatic power-off on normal plugin shutdown is enabled by default; watchdog fallback depends on the relay still running. Abrupt power loss cannot be guaranteed to turn off a separately powered light. This add-on has offline protocol tests but still requires an end-to-end test in SignalRGB. Network module and discovery registration use the runtime TCP API and the structural pattern of the existing Secretlab add-on. The precise zone mapping, sustained frame rate and reconnection behavior are not physically verified. No consumer network addresses or capture files are included.

TCP port 5577 is unauthenticated on the tested device. Do not expose it to the internet; restrict access appropriately on the LAN. Other Magic Home or Surplife controller models are not claimed to be compatible.

MIT License.

## Stream Deck+ brightness dial (relay 0.4.0)

A local Stream Deck encoder can query or adjust the brightness of this controller only. It sends JSON to UDP 127.0.0.1:46829 using `v:1`, `ip`, and `op` (`brightness.get`, `brightness.adjust` with integer `delta` in -100…100, or `brightness.toggle`). The relay replies to the sender with `brightness.state` and `level` (0–100) while the controller is actively registered and rendering. The level is a persistent per-controller multiplier, applied after the device's existing brightness and canvas effect. Zero uses the existing power-off command; toggle restores the last nonzero level. Blackout and shutdown retain priority. This API never connects to a controller on a dial request and accepts only loopback-origin messages. No SignalRGB HTTP API or Pro subscription is needed for this local control. The separate Stream Deck plugin provides the dial interface; this API has mock tests but needs end-to-end testing in the installed applications.
