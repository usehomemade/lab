import { FORK_URL } from "../fork";

// "Fork on Homemade": a small card that floats in the bottom right corner of
// every console and never hides. On desktop it sits in the agent panel's footer
// (or in the corner when the panel is collapsed); on phones it rests above the
// agent sheet, raised or lowered. The stage is padded so it never covers a control.
export function ForkBanner() {
  return (
    <a className="fork" href={FORK_URL} target="_blank" rel="noopener" data-agent-hidden aria-label="Fork on Homemade: run your own copy">
      <span className="fork-mark" aria-hidden="true">
        <img src="/homemade-mark.svg" alt="" width="20" height="20" />
      </span>
      <span className="fork-text" aria-hidden="true">
        <strong>Fork on Homemade</strong>
        <span>Run your own copy</span>
      </span>
      <span className="fork-go" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path d="M5.5 10.5 10.5 5.5M6.5 5.5h4v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </a>
  );
}
