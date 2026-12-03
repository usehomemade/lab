import { Button } from "@ui-sdk/react/button";
import { linkClick } from "./router";

export function NotFound() {
  return (
    <main className="not-found">
      <h1>Nothing plugged in here</h1>
      <p>This console doesn't exist.</p>
      <Button className="btn btn-quiet" render={<a href="/" onClick={linkClick} />}>
        Back to the lab
      </Button>
    </main>
  );
}
