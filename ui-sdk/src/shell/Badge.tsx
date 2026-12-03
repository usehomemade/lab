// "Made with Homemade": in a strip at the bottom of every page. The page scrolls
// above the strip (#root stops at --badge-space), so it never covers a control.
export function Badge() {
  return (
    <div className="badge-strip" data-agent-hidden>
      <a className="hm-badge" href="https://homemade.dev" target="_blank" rel="noopener">
        <img src="/homemade-mark.svg" alt="" width="20" height="20" />
        <span>
          Made with <strong>Homemade</strong>
        </span>
      </a>
    </div>
  );
}
