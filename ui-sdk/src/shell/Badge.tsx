// "Made with Homemade": fixed at the bottom center of every page. Pages reserve
// room for it with the --badge-space variable, so it never sits on a control.
export function Badge() {
  return (
    <a className="hm-badge" href="https://homemade.dev" target="_blank" rel="noopener" data-agent-hidden>
      <img src="/homemade-mark.svg" alt="" width="20" height="20" />
      <span>
        Made with <strong>Homemade</strong>
      </span>
    </a>
  );
}
