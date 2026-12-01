# SUPERSONIC GOOSE (WebXR VR Flight Combat)

A fast-paced, chaotic, cartoon-styled 3D WebXR VR flight game built with **Three.js** and the **WebXR Device API**, designed for **Meta Quest 3** and desktop browsers.

## Running Locally (Desktop)

1. Start the built-in static server from PowerShell:
   ```powershell
   cd C:\Users\lazop\.gemini\antigravity\scratch\supersonic-goose
   .\serve.ps1
   ```
2. Open `http://localhost:8080` in Chrome, Edge, or Firefox.

## Playing on Meta Quest 3 (WebXR `immersive-vr`)

WebXR requires a **secure context (HTTPS)** when accessed over the network:
- **Static Hosting (Easiest):** Deploy this folder directly to GitHub Pages, Cloudflare Pages, Netlify, or Vercel (all provide HTTPS out of the box), then open the URL in **Meta Quest Browser** and click **ENTER VR**.
- **Local Dev via USB/ADB:** Connect your Quest 3 via USB with ADB port forwarding (`adb reverse tcp:8080 tcp:8080`) and open `http://localhost:8080` in Meta Quest Browser (`localhost` is treated as a secure context).
- **Local LAN Tunnel:** Expose port `8080` over HTTPS using `cloudflared tunnel --url http://localhost:8080` or `ngrok http 8080`.

## Controls

### Meta Quest 3 (WebXR Controllers)
- **Right Trigger / Left Trigger:** Fire eye lasers (hold for continuous fire)
- **Right Grip:** Supersonic Boost (light squeeze: Turbo, full squeeze: Supersonic + Sonic Boom!)
- **Right Thumbstick:** Control flight direction (yaw & pitch)
- **Left Thumbstick:** Control pitch & yaw
- **Left Grip:** Perform Barrel Roll dodge
- **A / X Button:** Perform Vertical Loop
- **B Button:** Goose HONK!
- **Y Button:** Pause Menu (point controller ray + pull trigger to select VR menu buttons)

### Desktop Browser
- **W / S:** Increase / Decrease Throttle (0% – 100%)
- **Shift (Hold):** 110% Thrust (Supersonic Mode + Mach shockwave + sonic boom!)
- **A / D:** Manual Roll Left / Right
- **Q / E or Left / Right:** Turn Left / Right
- **Mouse Move or Up / Down:** Pitch & Smooth Steer
- **Left Click or F:** Fire eye lasers (hold for continuous fire)
- **R:** Barrel Roll dodge
- **L:** Vertical Loop
- **H:** Goose HONK!
- **Esc / P:** Pause Menu
