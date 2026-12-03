// The contract between the shell and each demo. Do not change it without telling every demo owner.
export type DemoMeta = {
  /** URL segment, for example "drum-machine" */
  id: string;
  title: string;
  /** One sentence for the home page card */
  blurb: string;
  /** CSS color used for the demo's card and agent panel */
  accent: string;
  /** What the agent tries to do when the visitor presses "Let the agent play" (the visitor can edit it) */
  agentGoal: string;
  /** Extra instructions for the model: what the controls mean, timing, what a good result is */
  agentInstructions: string;
};
