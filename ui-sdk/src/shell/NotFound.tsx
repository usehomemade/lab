import { demos } from "../demos/registry";

// Only seen in local development when no console is picked.
export function NotFound() {
  return (
    <main className="not-found">
      <h1>Nothing plugged in here</h1>
      <p>
        Pick a console with <code>?demo=</code> followed by one of: {demos.map((d) => d.id).join(", ")}.
      </p>
    </main>
  );
}
