// The live buttons' corners before this change, for the side-by-side.
const as = (list: string, radius: string) => `body.round.round.round :is(${list}),body .round.round.round :is(${list}){border-radius:${radius}!important}`;
export const ROUND = [
  as(".genre-chip", "6px"),
  as(".genre-tag,.site-signup", "999px"),
  as(".btn,.browse-grid-listen", "8px"),
  as(".bottom-nav-icon", "9px"),
  as(".bottom-nav-create .bottom-nav-icon", "11px"),
].join("\n");
