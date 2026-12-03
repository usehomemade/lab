import { Button } from "@ui-sdk/react/button";
import { lazy, Suspense, useEffect } from "react";
import { demos } from "../demos/registry";
import { linkClick } from "./router";

// three.js loads in its own chunk, shared with the consoles that use it.
const RackPreview = lazy(() => import("./RackPreview").then((m) => ({ default: m.RackPreview })));

const BARS = 14;

export function Home() {
  useEffect(() => {
    document.title = "UI SDK lab · Homemade";
  }, []);

  return (
    <main className="home">
      <div className="home-glow" aria-hidden="true" />
      <header className="home-hero chassis">
        <span className="screw" data-pos="tl" />
        <span className="screw" data-pos="tr" />
        <span className="screw" data-pos="bl" />
        <span className="screw" data-pos="br" />
        <div className="hero-screen">
          <h1>Consoles an AI can play</h1>
          <p>
            Four instruments built with Vercel Labs' <a href="https://ui-sdk.dev" target="_blank" rel="noopener">UI SDK</a>. Open one,
            press Let the agent play, and watch a live model work every knob, fader and switch.
          </p>
        </div>
        <div className="hero-side" aria-hidden="true">
          <span className="grille" />
          <span className="hero-leds">
            {demos.map((meta, i) => (
              <span key={meta.id} style={{ "--c": meta.accent, "--i": i } as React.CSSProperties} />
            ))}
          </span>
          <span className="engraved">UI SDK lab</span>
        </div>
      </header>

      <ul className="rack" aria-label="Consoles">
        {demos.map((meta, index) => (
          <li key={meta.id} style={{ "--accent": meta.accent } as React.CSSProperties}>
            <Button
              className="unit"
              render={<a href={`/${meta.id}`} onClick={linkClick} />}
              onPointerEnter={() => void meta.load().catch(() => {})}
              onFocus={() => void meta.load().catch(() => {})}
            >
              <span className="unit-face" aria-hidden="true">
                <Suspense fallback={null}>
                  <RackPreview id={meta.id} accent={meta.accent} />
                </Suspense>
                <span className="screw" data-pos="tl" />
                <span className="screw" data-pos="tr" />
                <span className="screw" data-pos="bl" />
                <span className="screw" data-pos="br" />
                <span className="unit-meter">
                  {Array.from({ length: BARS }, (_, bar) => (
                    <span key={bar} style={{ "--i": bar, "--seed": (bar * 7 + index * 3) % 11 } as React.CSSProperties} />
                  ))}
                </span>
                <span className="unit-serial">{String(index + 1).padStart(2, "0")}</span>
              </span>
              <span className="unit-body">
                <span className="unit-title">{meta.title}</span>
                <span className="unit-blurb">{meta.blurb}</span>
              </span>
              <span className="unit-go">
                Open console
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </Button>
          </li>
        ))}
      </ul>

      <footer className="home-foot">
        <a href="https://github.com/usehomemade/lab" target="_blank" rel="noopener">
          Source on GitHub
        </a>
      </footer>
    </main>
  );
}
